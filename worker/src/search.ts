/**
 * Recherche d'un jeu par son nom, gratuite et sans clé :
 *  1. Philibert : résultats de recherche (nom, jaquette, joueurs, durée, âge, EAN), accessoires écartés,
 *     jeu de base classé avant ses extensions.
 *  2. BoardGameGeek en repli (jeux absents de Philibert, titres anglais) : API XML si un jeton
 *     BGG_TOKEN est configuré, sinon la recherche publique du site.
 */
import { parseFeatures } from './ean';

export interface SearchHit {
  name: string;
  image?: string;
  ean?: string;
  url?: string;
  year?: number;
  bggId?: number;
  minPlayers?: number;
  maxPlayers?: number;
  minDuration?: number;
  maxDuration?: number;
  age?: number;
  source: 'philibert' | 'bgg';
}

const PHILIBERT = 'https://www.philibertnet.com';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; LudothequeLumo/1.0; +https://ludovicfremaut.github.io/Ludotheque/)',
  'Accept-Language': 'fr-FR,fr;q=0.9',
};

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;|&rsquo;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Accessoires, goodies et figurines : jamais proposés comme jeu. */
const ACCESSORY =
  /sticker|autocollant|pochette|sleeve|prot[eè]ge|insert|rangement|organi[sz]|\bpions?\b|tapis|playmat|feuille de score|compatible|\b3d\b|upgrade|token|\bjetons?\b|plateau n[ée]opr|set de d|figurine|peinture|paint|citadel|warhammer|bo[iî]te de rangement|carte promo|goodies|puzzle/i;
/** Extensions et déclinaisons : gardées, mais après le jeu de base. */
const EXTENSION = /extension|\bext\b|expansion|pack|booster|promo|bandits?\b|big box|anniversaire|xxl|deluxe|collector|kids|junior|duel|mon premier/i;

/** Classe les résultats : nom exact, puis commençant par la recherche, jeux de base d'abord. */
export function rank<T extends { name: string }>(hits: T[], q: string): T[] {
  const f = slug(q);
  const words = f.split(' ').filter(Boolean);
  const score = (h: T) => {
    const n = slug(h.name);
    let s = n === f ? 100 : n.startsWith(f) ? 70 : n.includes(f) ? 55 : words.every((w) => n.includes(w)) ? 40 : 10;
    if (EXTENSION.test(h.name) && !EXTENSION.test(q)) s -= 25;
    return s - Math.min(n.length, 60) / 20;
  };
  return hits
    .map((h) => [h, score(h)] as const)
    .sort((a, b) => b[1] - a[1])
    .map(([h]) => h);
}

/** Racine tolérante d'un mot : sans « e », « s » ou « x » final (labyrinthe → labyrinth). */
export const fuzzyRoot = (w: string) => (w.length > 4 ? w.replace(/(?:es|e|s|x)$/, '') : w);

/** Autres écritures à essayer quand la recherche exacte ne donne rien de proche (3 au plus). */
export function variants(q: string): string[] {
  const base = slug(q);
  const words = base.split(' ').filter(Boolean);
  const out = new Set<string>();
  out.add(base); // sans accents ni ponctuation
  out.add(words.map(fuzzyRoot).join(' ')); // labyrinthe → labyrinth
  out.add(words.map((w) => (w.length > 4 && !/[esx]$/.test(w) ? `${w}e` : w)).join(' ')); // labyrinth → labyrinthe
  if (words.length > 1) out.add([...words].sort((a, b) => b.length - a.length)[0]); // le mot le plus parlant seul
  out.delete(q.toLowerCase().trim());
  return [...out].filter((v) => v.length >= 2).slice(0, 3);
}

/** Cartes produit d'une page de résultats Philibert. */
export function parsePhilibertSearch(html: string): SearchHit[] {
  const titles = [...html.matchAll(/<a[^>]*class="[^"]*product-card__title[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  const hits: SearchHit[] = [];
  titles.forEach((t, i) => {
    const before = html.slice(i ? titles[i - 1].index! : Math.max(0, t.index! - 20000), t.index!);
    const after = html.slice(t.index!, i + 1 < titles.length ? titles[i + 1].index! : t.index! + 6000);
    const url = t[1].startsWith('/') ? PHILIBERT + t[1] : t[1];
    const name = decode(t[2]);
    if (!name || ACCESSORY.test(name)) return;
    // Vignette principale (la seconde, « --over », est l'image de survol).
    const thumbs = [...before.matchAll(/class="product-card__thumb(?! product-card__thumb--over)[^"]*"[^>]*\ssrc="([^"]+)"/g)];
    const features = [...after.matchAll(/product-card__feature">([^<]+)</g)].map((m) => decode(m[1]));
    const hit: SearchHit = { ...parseFeatures(features), name, url, source: 'philibert' } as SearchHit;
    const ean = /-(\d{8,14})\.html$/.exec(url)?.[1];
    if (ean) hit.ean = ean;
    const img = thumbs.at(-1)?.[1];
    if (img) hit.image = img.replace('-large_default/', '-thickbox_default/');
    if (!hits.some((h) => h.url === url)) hits.push(hit);
  });
  return hits;
}

async function get(url: string, headers: Record<string, string> = {}, timeoutMs = 8000) {
  try {
    const res = await fetch(url, { headers: { ...HEADERS, ...headers }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
    return res.ok ? res : null;
  } catch {
    return null;
  }
}

async function fromPhilibert(q: string): Promise<SearchHit[]> {
  const res = await get(`${PHILIBERT}/fr/recherche?search_query=${encodeURIComponent(q)}`, { Accept: 'text/html' });
  return res ? parsePhilibertSearch(await res.text()) : [];
}

/** Résultats XML de l'API BoardGameGeek (search). */
export function parseBggSearch(xml: string): SearchHit[] {
  return [...xml.matchAll(/<item[^>]*\bid="(\d+)"[^>]*>([\s\S]*?)<\/item>/g)].map((m) => {
    const name = decode(/<name[^>]*value="([^"]+)"/.exec(m[2])?.[1] ?? '');
    const year = Number(/<yearpublished[^>]*value="(\d+)"/.exec(m[2])?.[1]) || undefined;
    return { name, year, bggId: Number(m[1]), url: `https://boardgamegeek.com/boardgame/${m[1]}`, source: 'bgg' as const };
  });
}

async function fromBgg(q: string, token?: string): Promise<SearchHit[]> {
  if (token) {
    const res = await get(`https://boardgamegeek.com/xmlapi2/search?type=boardgame&query=${encodeURIComponent(q)}`, { Authorization: `Bearer ${token}` });
    if (res) return parseBggSearch(await res.text()).filter((h) => h.name);
  }
  // Sans jeton : recherche publique du site (peut être refusée par sa protection anti-robots).
  const res = await get(`https://boardgamegeek.com/search/boardgame?nosession=1&showcount=10&q=${encodeURIComponent(q)}`, { Accept: 'application/json' });
  if (!res || !/json/.test(res.headers.get('content-type') ?? '')) return [];
  const data = (await res.json()) as { items?: { objectid?: string | number; name?: string; yearpublished?: string | number }[] };
  return (data.items ?? [])
    .filter((i) => i.name && i.objectid)
    .map((i) => ({ name: String(i.name), year: Number(i.yearpublished) || undefined, bggId: Number(i.objectid), url: `https://boardgamegeek.com/boardgame/${i.objectid}`, source: 'bgg' as const }));
}

export async function searchGames(raw: string, env: { BGG_TOKEN?: string }, ctx?: ExecutionContext, limit = 10, bgg = true): Promise<SearchHit[]> {
  const q = raw.trim().slice(0, 80);
  if (q.length < 2) return [];
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(`https://lumo.cache/search-v2/${limit}${bgg ? '' : 'n'}/${encodeURIComponent(slug(q))}`);
  const hit = await cache.match(key);
  if (hit) return (await hit.json()) as SearchHit[];

  const isClose = (h: SearchHit) => {
    const n = slug(h.name);
    return n.includes(slug(q)) || slug(q).split(' ').every((w) => n.includes(fuzzyRoot(w)));
  };
  let hits = rank(await fromPhilibert(q).catch(() => []), q);
  // Orthographes proches : sans accents, singulier/pluriel, « Labyrinthe »/« Labyrinth », mot en trop.
  if (!hits.some(isClose)) {
    const extra = await Promise.all(variants(q).map((v) => fromPhilibert(v).catch(() => [])));
    const seen = new Set(hits.map((h) => h.url));
    for (const h of extra.flat()) if (!seen.has(h.url)) (seen.add(h.url), hits.push(h));
    hits = rank(hits, q);
  }
  // Repli BoardGameGeek quand Philibert ne propose rien de proche.
  const close = hits.filter(isClose);
  if (!close.length && bgg) {
    const bgg = rank(await fromBgg(q, env.BGG_TOKEN).catch(() => []), q);
    hits = [...hits.slice(0, 4), ...bgg.slice(0, 6)];
  }
  hits = hits.slice(0, limit);

  const put = cache.put(key, new Response(JSON.stringify(hits), { headers: { 'Cache-Control': `max-age=${hits.length ? 86400 : 3600}` } }));
  if (ctx) ctx.waitUntil(put);
  else await put;
  return hits;
}
