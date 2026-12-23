/**
 * Lumo — Cloudflare Worker gratuit, propulsé par Workers AI (aucune clé API).
 * L'IA tourne sur l'offre gratuite de Cloudflare (10 000 neurones par jour).
 *
 *
 * L'IA (chat, identify, enrich) est réservée à la version web. Les apps des stores utilisent l'IA du téléphone
 * ou celle que l'utilisateur a branchée : elles n'ont droit ici qu'aux recherches, qui ne consomment pas d'IA.
 *
 *  GET  /          → { ok, name: 'Lumo' }
 *  GET  /news      → { items }            nouveautés lues sur Philibert (cache 6 h)
 *  POST /chat      { messages, collection }  → { text }
 *  POST /identify  { image (dataURL) }       → { game }
 *  GET  /ean?code=  → { game | null }      jeu trouvé par code-barres (Philibert, UPCitemdb, Open Products Facts)
 *  GET  /search?q= → { items }          jeux par nom (Philibert, repli BoardGameGeek)
 *  POST /enrich    { name, publisher? }     → { game }  fiche pré-remplie par l'IA à partir du nom
 *  POST /match     { text, title, name }     → { candidates } jeu retrouvé d'après le texte lu sur la boîte (sans IA)
 *  POST /report    { question, text }       → { ok }    signalement d'une réponse de l'IA
 */

import { eanHints, lookupEanDetailed } from './ean';
import { collectionLines, estimateNeurons, networkOf, TOTAL_LIMIT_MESSAGE } from './quota-core';
import { counterOf, QuotaError, runAi, type QuotaEnv } from './quota';
import { parsePhilibertSearch, rank, searchGames, slug, type SearchHit } from './search';

export { LumoCounter } from './quota';

interface Env extends QuotaEnv {
  /** Anti-rafale : nombre de requêtes par minute et par réseau. */
  BURST?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  ALLOWED_ORIGINS: string;
  /** Jeton facultatif de l'API XML BoardGameGeek (gratuit, sur inscription). */
  BGG_TOKEN?: string;
}

/** Gemma 4 : disponible sur l'offre gratuite, multimodal (texte + image). */
const MODEL = '@cf/google/gemma-4-26b-a4b-it';
/** Modèle utilisé pour reconnaître les boîtes en photo. */
const VISION_MODEL = MODEL;
const FALLBACK_VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';

const PHILIBERT = 'https://www.philibertnet.com';
/** Pages lues : nouveautés (2 pages) et jeux à venir. */
const NEWS_URLS = [`${PHILIBERT}/fr/nouveaux-produits`, `${PHILIBERT}/fr/nouveaux-produits?p=2`, `${PHILIBERT}/fr/18622-a-venir`];
/** Écarte figurines, peinture et accessoires : Lumo ne propose que des jeux. */
const NOT_A_GAME = /warhammer|citadel|figurine|peinture|paint|pinceau|sleeve|prot[eè]ge|dés\b|set de d[ée]s|tapis|playmat|insert|organiseur|torchlight|\bteam\b|équipe de/i;

const SYSTEM = `Tu es Lumo, le compagnon de table de l'application Ludothèque.
Tu parles français, avec chaleur et concision (8 lignes maximum sauf demande contraire).
Tu connais la collection de l'utilisateur (une ligne par jeu : nom|statut si non possédé|joueurs|durée max|complexité|note|catégories) : appuie-toi dessus en priorité pour conseiller quoi jouer.
Pour les nouveautés et les idées d'achat : utilise en priorité la liste « Nouveautés Philibert » fournie quand elle est présente,
propose 3 à 5 jeux absents de sa collection qui correspondent à ses goûts, avec pour chacun une phrase de pitch
et un lien d'achat au format Markdown [Voir sur Philibert](URL). Utilise l'URL fournie dans la liste quand elle existe, sinon
https://www.philibertnet.com/fr/recherche?search_query=NOM+DU+JEU.
N'invente jamais un jeu ni une caractéristique : si tu n'es pas sûr, dis-le.
Tu ne parles que de jeux de société et de soirées jeux : décline gentiment tout autre sujet.
Ton public est familial : aucun propos haineux, sexuel, violent ou dangereux, même si on te le demande.`;

/** Origine des apps iPhone (capacitor://localhost) et Android (https://localhost). */
const STORE_APP = /^(capacitor|https):\/\/localhost$/;

const NEWS_HINT = /nouveau|nouveaut|sortie|r[ée]cent|acheter|achat|cadeau|offrir|id[ée]e|recommand|conseill|d[ée]couvr|philibert|boutique/i;

/* ---------------------------------------------------------------- utilitaires */

function corsHeaders(origin: string | null, env: Env) {
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
  const ok = !!origin && (allowed.includes(origin) || origin.startsWith('http://localhost'));
  return {
    ok,
    headers: {
      'Access-Control-Allow-Origin': ok ? origin! : allowed[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      Vary: 'Origin',
    } as Record<string, string>,
  };
}

const json = (data: unknown, headers: Record<string, string>, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

/** Workers AI renvoie soit { response }, soit un objet au format OpenAI. */
function textOf(out: unknown): string {
  const o = out as { response?: unknown; choices?: { message?: { content?: unknown } }[] };
  const raw = o?.response ?? o?.choices?.[0]?.message?.content ?? '';
  return typeof raw === 'string' ? raw : JSON.stringify(raw);
}

function parseJsonLoose(text: string): Record<string, unknown> {
  const m = /\{[\s\S]*\}/.exec(text.replace(/```(?:json)?/g, ''));
  try {
    return m ? JSON.parse(m[0]) : {};
  } catch {
    return {};
  }
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/* ---------------------------------------------------------- nouveautés Philibert */

/** Cartes à collectionner et recharges : Philibert leur donne parfois un nombre de joueurs. */
const REFILL = /booster|\bdisplay\b|deck de d[ée]marrage|tr[ée]sor des illumineurs/i;

/** Vrais jeux de société d'une page de liste (joueurs et durée connus), avec jaquette et lien. */
export const parsePhilibertNews = (html: string) => parsePhilibertSearch(html).filter((h) => h.minPlayers && h.maxPlayers && h.minDuration && !REFILL.test(h.name) && !NOT_A_GAME.test(h.name));

async function philibertNews(ctx?: ExecutionContext): Promise<SearchHit[]> {
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request('https://lumo.cache/philibert-news-v2');
  const hit = await cache.match(key);
  if (hit) return (await hit.json()) as SearchHit[];

  const all = new Map<string, SearchHit>();
  const pages = await Promise.all(
    NEWS_URLS.map(async (url) => {
      try {
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; LudothequeLumo/1.0)',
            'Accept-Language': 'fr-FR,fr;q=0.9',
            Accept: 'text/html',
          },
          redirect: 'follow',
        });
        return res.ok ? parsePhilibertNews(await res.text()) : [];
      } catch {
        return []; // boutique injoignable : on garde les autres pages
      }
    }),
  );
  for (const it of pages.flat()) if (!all.has(it.url!)) all.set(it.url!, it);
  const items = [...all.values()].slice(0, 60);
  if (items.length) {
    const put = cache.put(key, new Response(JSON.stringify(items), { headers: { 'Cache-Control': 'max-age=21600' } }));
    if (ctx) ctx.waitUntil(put);
    else await put;
  }
  return items;
}

/* ------------------------------------------------------------------- routes */

async function chat(req: Request, env: Env, ctx: ExecutionContext, ip: string) {
  const body = (await req.json()) as { messages?: { role: string; content: string }[]; collection?: unknown };
  const messages = (body.messages ?? [])
    .slice(-12)
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) }));
  const last = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';

  let context = `Collection de l'utilisateur : \n${collectionLines(body.collection) || '(vide)'}`;
  if (NEWS_HINT.test(last)) {
    const news = (await philibertNews(ctx)).slice(0, 30);
    context += news.length
      ? `\n\nNouveautés Philibert (lues sur philibertnet.com aujourd'hui) :\n${news.map((n) => `- ${n.name} (${n.minPlayers}-${n.maxPlayers} joueurs, ${n.minDuration} min) : ${n.url}`).join('\n')}`
      : `\n\nLa liste des nouveautés Philibert n'a pas pu être lue : propose des jeux récents que tu connais avec certitude, avec un lien de recherche Philibert, et précise que la liste en direct est indisponible.`;
  }

  const system = `${SYSTEM}\n\n${context}`;
  const chars = system.length + messages.reduce((n, m) => n + m.content.length, 0);
  const out = await runAi(env, ip, MODEL, {
    messages: [{ role: 'system', content: system }, ...messages],
    max_tokens: 1200,
    temperature: 0.6,
    chat_template_kwargs: { enable_thinking: false },
  }, estimateNeurons(MODEL, chars, 1200));
  const text = textOf(out).trim();
  if (!text) console.warn('Réponse vide', JSON.stringify(out).slice(0, 800));
  return text ? { text } : { text: "Je n'ai pas de réponse pour l'instant, réessayez.", debug: JSON.stringify(out).slice(0, 400) };
}

/** Modèles de vision gratuits comparables (le paramètre `model` sert aux tests). */
const VISION_MODELS = ['@cf/google/gemma-4-26b-a4b-it', '@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/mistralai/mistral-small-3.1-24b-instruct', '@cf/thinkingmachines/inkling-2-small'];

const FICHE = `{"name": string, "confidence": nombre entre 0 et 1, "year": entier, "publisher": string, "minPlayers": entier, "maxPlayers": entier,
"minDuration": minutes, "maxDuration": minutes, "age": entier, "complexity": nombre de 1 à 5, "categories": [string], "mechanics": [string], "description": "une phrase"}`;

/** Complète la fiche d'un jeu connu par son nom (après un scan ou une saisie). */
async function enrich(req: Request, env: Env, ctx: ExecutionContext, ip: string) {
  const { name, publisher } = (await req.json()) as { name?: string; publisher?: string };
  const n = String(name ?? '').trim().slice(0, 120);
  if (n.length < 2) return null;
  // Fiche déjà demandée par quelqu'un : on la ressert sans consommer l'IA.
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(`https://lumo.cache/enrich-v1/${encodeURIComponent(slug(n))}/${encodeURIComponent(slug(String(publisher ?? '').slice(0, 60)))}`);
  const hit = await cache.match(key);
  if (hit) return (await hit.json()) as Record<string, unknown>;
  const out = await runAi(env, ip, MODEL, {
    messages: [
      {
        role: 'user',
        content: `Jeu de société : « ${n} »${publisher ? ` (éditeur : ${String(publisher).slice(0, 60)})` : ''}.
Donne sa fiche. Réponds UNIQUEMENT avec un objet JSON, en français :
${FICHE}
"name" est le nom du jeu tel qu'il est vendu en France. Omets les champs que tu ne connais pas avec certitude.
Si tu ne connais pas ce jeu, mets confidence à 0 et n'invente rien.`,
      },
    ],
    max_tokens: 800,
    temperature: 0.1,
    chat_template_kwargs: { enable_thinking: false },
  }, estimateNeurons(MODEL, 900, 800));
  const game = parseJsonLoose(textOf(out));
  if (typeof game.name !== 'string') return { name: n, confidence: 0 };
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(game), { headers: { 'Cache-Control': 'max-age=2592000' } })));
  return game;
}

async function identify(req: Request, env: Env, ctx: ExecutionContext, ip: string) {
  const { image, model } = (await req.json()) as { image?: string; model?: string };
  if (!/^data:image\/(?:jpeg|png|webp);base64,/.test(image ?? '') || image!.length > 6_000_000) return null;
  if (model && VISION_MODELS.includes(model)) return identifyWith(env, model, image!, ip);
  let game = await identifyWith(env, VISION_MODEL, image!, ip);
  if (!game.name) {
    // Second avis : un autre modèle gratuit. Moins fiable, donc confiance plafonnée (fiche à vérifier).
    const second = await identifyWith(env, FALLBACK_VISION_MODEL, image!, ip).catch(() => null);
    if (second?.name) game = { ...second, confidence: Math.min(Number(second.confidence) || 0, 0.5) };
  }
  return game.name ? resolveExact(game, env, ctx) : game;
}

const words = (s: string) => slug(s).split(' ').filter(Boolean);
/** Mots sans valeur pour distinguer deux produits (rééditions, articles, mentions de langue). */
const NOISE = new Set(['nouvelle', 'edition', 'vf', 'version', 'francaise', 'fr', 'jeu', 'de', 'base', 'le', 'la', 'les', 'l', 'd', 'du', 'des', 'et', 'the', 'a', 'en']);
const keyWords = (s: string) => words(s).filter((w) => !NOISE.has(w));

/**
 * Trouve le produit EXACT en boutique (jeu de base, édition ou extension) à partir de ce que l'IA a lu sur la boîte.
 * Un produit n'est retenu que si TOUS les mots de son nom figurent sur la boîte ; parmi eux, le nom le plus complet
 * gagne (« Super Colt Express » l'emporte sur « Colt Express »). Sans certitude, on renvoie les candidats.
 */
export function pickExact<T extends { name: string }>(hits: T[], read: string, modelName: string): { exact?: T; candidates: T[] } {
  const seen = new Set(words(read));
  const contained = hits.filter((h) => {
    const w = keyWords(h.name);
    return w.length > 0 && w.every((x) => seen.has(x));
  });
  contained.sort((a, b) => keyWords(b.name).length - keyWords(a.name).length);
  const best = contained[0];
  const tie = best && contained[1] && keyWords(contained[1].name).length === keyWords(best.name).length && slug(contained[1].name) !== slug(best.name);
  // Le nom complet du produit doit aussi couvrir ce que l'IA a reconnu (pas d'extension prise pour la base, ni l'inverse).
  const coversModel = best && keyWords(modelName).every((x) => keyWords(best.name).includes(x) || !seen.has(x));
  if (best && !tie && coversModel) return { exact: best, candidates: [] };
  const want = slug(modelName);
  const exactName = hits.find((h) => slug(h.name) === want);
  if (exactName && contained.length <= 1) return { exact: exactName, candidates: [] };
  return { candidates: hits.slice(0, 8) };
}

/**
 * Retrouve un jeu d'après le texte que le téléphone a lu sur la boîte. Aucune IA ici, donc aucune certitude :
 * on renvoie toujours une liste à confirmer, le produit dont tout le nom figure sur la boîte en premier.
 */
async function match(req: Request, env: Env, ctx: ExecutionContext) {
  const body = (await req.json()) as { text?: unknown; title?: unknown; name?: unknown };
  const str = (x: unknown, n: number) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
  const [name, title, text] = [str(body.name, 80), str(body.title, 80), str(body.text, 2000)];
  if (name.length < 2 && title.length < 2) return null;
  const core = keyWords(title || name).slice(0, 2).join(' ');
  const queries = [...new Set([name, title, core].filter((q) => q.length > 1))];
  const lists = await Promise.all(queries.map((q) => searchGames(q, env, ctx, 12).catch(() => [])));
  const hits = rank([...new Map(lists.flat().map((h) => [h.url ?? h.name, h])).values()], title || name);
  const read = [text, title, name].join(' ');
  const best = pickExact(hits, read, title).exact ?? pickExact(hits, read, name).exact;
  return { candidates: (best ? [best, ...hits.filter((h) => h !== best)] : hits).slice(0, 8), sure: !!best };
}

/** Remplace la photo par la jaquette officielle du produit exact (Philibert, sinon BoardGameGeek), ou propose des candidats. */
async function resolveExact(game: Record<string, unknown>, env: Env, ctx?: ExecutionContext) {
  const name = String(game.name);
  const title = typeof game.title === 'string' ? game.title : '';
  const read = [game.text, title, name].filter((x) => typeof x === 'string').join(' ');
  // Requêtes : nom et titre lus, puis le cœur du nom (« Catan » pour « Catan le jeu de base ») pour que le jeu de base,
  // ses éditions et ses extensions figurent tous parmi les candidats.
  const core = keyWords(name).slice(0, 2).join(' ');
  const queries = [...new Set([name, title, core].filter((q) => q && q.length > 1))];
  const lists = await Promise.all(queries.map((q) => searchGames(q, env, ctx, 12).catch(() => [])));
  const hits = rank([...new Map(lists.flat().map((h) => [h.url ?? h.name, h])).values()], name);
  const { exact, candidates } = pickExact(hits, read, name);
  const { text: _t, title: _ti, ...rest } = game;
  if (!exact) {
    return { ...rest, confidence: Math.min(Number(game.confidence) || 0, 0.5), exact: false, candidates };
  }
  return {
    ...rest,
    name: exact.name,
    image: exact.image,
    ean: exact.ean ?? game.ean,
    url: exact.url,
    year: exact.year ?? game.year,
    minPlayers: exact.minPlayers ?? game.minPlayers,
    maxPlayers: exact.maxPlayers ?? game.maxPlayers,
    minDuration: exact.minDuration ?? game.minDuration,
    maxDuration: exact.maxDuration ?? game.maxDuration,
    age: exact.age ?? game.age,
    coverFrom: exact.source,
    exact: true,
  };
}

async function identifyWith(env: Env, visionModel: string, image: string, ip: string): Promise<Record<string, unknown>> {
  const out = await runAi(env, ip, visionModel, {
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: image } },
          {
            type: 'text',
            text: `Identifie ce jeu de société à partir de la photo de sa boîte (ou de son matériel).
La précision est essentielle : un jeu de base, une édition (Super, Duel, Big Box, Junior, Kids, Deluxe, anniversaire…)
et une extension sont des produits différents. Ne simplifie jamais le titre.
1. "text" : recopie TOUT le texte lisible sur la boîte, mot pour mot (titre, sous-titre, mentions « extension », « Duel », « Super », éditeur…).
2. "title" : le titre complet exact tel qu'imprimé, avec ses mots d'édition ou d'extension.
3. "name" : le nom complet tel qu'il est vendu en France (même précision que "title").
Réponds UNIQUEMENT avec un objet JSON, en français :
{"text": string, "title": string, "name": string, "isExpansion": booléen, "confidence": nombre entre 0 et 1, "year": entier, "publisher": string, "minPlayers": entier, "maxPlayers": entier,
"minDuration": minutes, "maxDuration": minutes, "age": entier, "complexity": nombre de 1 à 5, "categories": [string], "mechanics": [string], "description": "une phrase"}
Omets les champs que tu ne connais pas avec certitude. Si tu ne reconnais pas le jeu, mets confidence à 0.`,
          },
        ],
      },
    ],
    max_tokens: 1000,
    temperature: 0.1,
    ...(visionModel.includes('gemma') ? { chat_template_kwargs: { enable_thinking: false } } : {}),
  }, estimateNeurons(visionModel, 1600, 1000, 1500));
  const game = parseJsonLoose(textOf(out));
  if (typeof game.name === 'string' && game.name) return game;
  console.warn('Identification vide', JSON.stringify(out).slice(0, 800));
  return { name: '', confidence: 0, debug: JSON.stringify(out).slice(0, 600) };
}

/** Enregistre le signalement d'une réponse de Lumo (sans aucune donnée sur la personne). */
async function report(req: Request, env: Env) {
  const { question, text } = (await req.json()) as { question?: unknown; text?: unknown };
  const reponse = typeof text === 'string' ? text.trim().slice(0, 4000) : '';
  if (!reponse) return false;
  await counterOf(env).report(typeof question === 'string' ? question.slice(0, 1000) : '', reponse);
  return true;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { ok, headers } = corsHeaders(req.headers.get('Origin'), env);
    if (req.method === 'OPTIONS') return new Response(null, { headers });
    const path = new URL(req.url).pathname.replace(/\/$/, '');
    const ip = req.headers.get('CF-Connecting-IP') ?? 'inconnue';
    if (env.BURST && !(await env.BURST.limit({ key: networkOf(ip) })).success)
      return json({ error: 'Trop de demandes à la fois, patientez une minute.' }, headers, 429);

    try {
      if (req.method === 'GET') {
        if (path.endsWith('/news')) return json({ items: await philibertNews(ctx) }, headers);
        if (path.endsWith('/search')) {
          if (!ok) return json({ error: 'Origine non autorisée' }, headers, 403);
          return json({ items: await searchGames(new URL(req.url).searchParams.get('q') ?? '', env, ctx) }, headers);
        }
        if (path.endsWith('/ean')) {
          if (!ok) return json({ error: 'Origine non autorisée' }, headers, 403);
          const code = new URL(req.url).searchParams.get('code') ?? '';
          const { game, tried } = await lookupEanDetailed(code, ctx);
          if (game) return json({ game, tried }, headers);
          // Code inconnu partout : on propose les jeux de l'éditeur identifié par le préfixe du code.
          const hints = await eanHints(code, (q) => searchGames(q, env, ctx, 40, false)).catch(() => ({ suggestions: [] }));
          return json({ game: null, tried, ...hints }, headers);
        }
        return json({ ok: true, name: 'Lumo', model: MODEL }, headers);
      }
      if (req.method !== 'POST') return json({ error: 'Méthode non prise en charge' }, headers, 405);
      // Seule l'app (origines autorisées) peut consommer le quota gratuit.
      if (!ok) return json({ error: 'Origine non autorisée' }, headers, 403);

      if (path.endsWith('/match')) {
        const found = await match(req, env, ctx);
        return found ? json(found, headers) : json({ error: 'Texte manquant' }, headers, 400);
      }
      if (/\/(chat|enrich|identify)$/.test(path) && STORE_APP.test(req.headers.get('Origin') ?? ''))
        return json({ error: 'Cette IA est réservée à la version web.' }, headers, 403);

      if (path.endsWith('/chat')) return json(await chat(req, env, ctx, ip), headers);
      if (path.endsWith('/enrich')) {
        const game = await enrich(req, env, ctx, ip);
        return game ? json({ game }, headers) : json({ error: 'Nom manquant' }, headers, 400);
      }
      if (path.endsWith('/identify')) {
        const game = await identify(req, env, ctx, ip);
        return game ? json({ game }, headers) : json({ error: 'Image invalide' }, headers, 400);
      }
      if (path.endsWith('/report')) return (await report(req, env)) ? json({ ok: true }, headers) : json({ error: 'Réponse manquante' }, headers, 400);
      return json({ error: 'Route inconnue' }, headers, 404);
    } catch (e) {
      if (e instanceof QuotaError) return json({ error: e.message }, headers, 429);
      const msg = String((e as Error)?.message ?? e);
      if (/4006|neuron|quota|limit|429|3040|capacity/i.test(msg))
        return json({ error: TOTAL_LIMIT_MESSAGE }, headers, 429);
      console.error('Erreur Lumo', msg);
      return json({ error: 'Lumo a rencontré une erreur, réessayez dans un instant.', detail: msg.slice(0, 300) }, headers, 502);
    }
  },
};
