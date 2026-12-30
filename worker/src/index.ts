/**
 * Service en ligne de l'app : IA gratuite de la version web, sur Cloudflare Workers AI (aucune clé API,
 * offre gratuite de 10 000 neurones par jour). Il ne lit ni ne renvoie aucune donnée de boutique ou d'un autre site.
 *
 * L'IA (chat, identify, enrich) est réservée à la version web. Les apps des stores utilisent l'IA du téléphone
 * ou celle que l'utilisateur a branchée ; elles n'ont droit ici qu'aux signalements.
 *
 *  GET  /          → { ok, name }
 *  POST /chat      { messages, collection, ideas }  → { text }
 *  POST /identify  { image (dataURL) }       → { game }  ce que l'IA lit sur la boîte ; l'app retrouve le jeu elle-même
 *  POST /enrich    { name, publisher? }      → { game }  fiche pré-remplie par l'IA à partir du nom
 *  POST /report    { question, text }        → { ok }    signalement d'une réponse de l'IA
 */

import { collectionLines, estimateNeurons, networkOf, TOTAL_LIMIT_MESSAGE } from './quota-core';
import { counterOf, QuotaError, runAi, type QuotaEnv } from './quota';

export { LumoCounter } from './quota';

interface Env extends QuotaEnv {
  /** Anti-rafale : nombre de requêtes par minute et par réseau. */
  BURST?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  ALLOWED_ORIGINS: string;
}

/** Gemma 4 : disponible sur l'offre gratuite, multimodal (texte + image). */
const MODEL = '@cf/google/gemma-4-26b-a4b-it';
/** Modèle utilisé pour reconnaître les boîtes en photo. */
const VISION_MODEL = MODEL;
const FALLBACK_VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';

const SYSTEM = `Tu es Gobelune, le compagnon de table de l'application Ludothèque.
Tu parles français, avec chaleur et concision (8 lignes maximum sauf demande contraire).
Tu connais la collection de l'utilisateur (une ligne par jeu : nom|statut si non possédé|joueurs|durée max|complexité|note|catégories) : appuie-toi dessus en priorité pour conseiller quoi jouer.
Pour une idée d'achat ou une découverte : choisis 3 à 5 jeux dans la liste « Jeux récents à découvrir » quand elle est fournie,
avec pour chacun une phrase de pitch et son nom écrit exactement comme dans la liste. N'écris jamais de lien : l'application les ajoute.
N'invente jamais un jeu ni une caractéristique : si tu n'es pas sûr, dis-le. Ne parle ni de prix ni de disponibilité.
Tu ne parles que de jeux de société et de soirées jeux : décline gentiment tout autre sujet.
Ton public est familial : aucun propos haineux, sexuel, violent ou dangereux, même si on te le demande.`;

/** Origine des apps iPhone (capacitor://localhost) et Android (https://localhost). */
const STORE_APP = /^(capacitor|https):\/\/localhost$/;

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

/* ------------------------------------------------------------------- routes */

async function chat(req: Request, env: Env, ip: string) {
  const body = (await req.json()) as { messages?: { role: string; content: string }[]; collection?: unknown; ideas?: unknown };
  const messages = (body.messages ?? [])
    .slice(-12)
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) }));
  let context = `Collection de l'utilisateur :\n${collectionLines(body.collection) || '(vide)'}`;
  if (typeof body.ideas === 'string' && body.ideas.trim()) context += `\n\nJeux récents à découvrir :\n${body.ideas.slice(0, 4000)}`;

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

const keyOf = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Complète la fiche d'un jeu connu par son nom (après un scan ou une saisie). */
async function enrich(req: Request, env: Env, ctx: ExecutionContext, ip: string) {
  const { name, publisher } = (await req.json()) as { name?: string; publisher?: string };
  const n = String(name ?? '').trim().slice(0, 120);
  if (n.length < 2) return null;
  // Fiche déjà demandée par quelqu'un : on la ressert sans consommer l'IA.
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(`https://ludotheque.cache/enrich-v2/${encodeURIComponent(keyOf(n))}/${encodeURIComponent(keyOf(String(publisher ?? '').slice(0, 60)))}`);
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

async function identify(req: Request, env: Env, ip: string) {
  const { image, model } = (await req.json()) as { image?: string; model?: string };
  if (!/^data:image\/(?:jpeg|png|webp);base64,/.test(image ?? '') || image!.length > 6_000_000) return null;
  if (model && VISION_MODELS.includes(model)) return identifyWith(env, model, image!, ip);
  let game = await identifyWith(env, VISION_MODEL, image!, ip);
  if (!game.title) {
    // Second avis : un autre modèle gratuit. Moins fiable, donc confiance plafonnée (fiche à vérifier).
    const second = await identifyWith(env, FALLBACK_VISION_MODEL, image!, ip).catch(() => null);
    if (second?.title) game = { ...second, confidence: Math.min(Number(second.confidence) || 0, 0.5) };
  }
  return game;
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
  if ((typeof game.name === 'string' && game.name) || (typeof game.title === 'string' && game.title)) return game;
  console.warn('Identification vide', JSON.stringify(out).slice(0, 800));
  return { name: '', confidence: 0, debug: JSON.stringify(out).slice(0, 600) };
}

/** Enregistre le signalement d'une réponse de l'IA (sans aucune donnée sur la personne). */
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
        // Anciennes routes de recherche en boutique, retirées : une app restée ouverte reçoit une erreur claire.
        if (path) return json({ error: 'Cette recherche n’existe plus : rouvrez l’app pour la mettre à jour.' }, headers, 410);
        return json({ ok: true, name: 'Ludothèque', model: MODEL }, headers);
      }
      if (req.method !== 'POST') return json({ error: 'Méthode non prise en charge' }, headers, 405);
      // Seule l'app (origines autorisées) peut consommer le quota gratuit.
      if (!ok) return json({ error: 'Origine non autorisée' }, headers, 403);

      if (/\/(chat|enrich|identify)$/.test(path) && STORE_APP.test(req.headers.get('Origin') ?? ''))
        return json({ error: 'Cette IA est réservée à la version web.' }, headers, 403);

      if (path.endsWith('/chat')) return json(await chat(req, env, ip), headers);
      if (path.endsWith('/enrich')) {
        const game = await enrich(req, env, ctx, ip);
        return game ? json({ game }, headers) : json({ error: 'Nom manquant' }, headers, 400);
      }
      if (path.endsWith('/identify')) {
        const game = await identify(req, env, ip);
        return game ? json({ game }, headers) : json({ error: 'Image invalide' }, headers, 400);
      }
      if (path.endsWith('/report')) return (await report(req, env)) ? json({ ok: true }, headers) : json({ error: 'Réponse manquante' }, headers, 400);
      return json({ error: 'Route inconnue' }, headers, 404);
    } catch (e) {
      if (e instanceof QuotaError) return json({ error: e.message }, headers, 429);
      const msg = String((e as Error)?.message ?? e);
      if (/4006|neuron|quota|limit|429|3040|capacity/i.test(msg))
        return json({ error: TOTAL_LIMIT_MESSAGE }, headers, 429);
      console.error('Erreur du service', msg);
      return json({ error: 'Gobelune a rencontré une erreur, réessayez dans un instant.', detail: msg.slice(0, 300) }, headers, 502);
    }
  },
};
