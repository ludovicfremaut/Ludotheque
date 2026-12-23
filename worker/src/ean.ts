/**
 * Recherche d'un jeu par code-barres (EAN/UPC), uniquement avec des sources gratuites et sans clé :
 *  1. Philibert (la plus grande boutique française de jeux de société) : sa recherche accepte l'EAN
 *     et l'adresse de chaque fiche se termine par l'EAN, ce qui permet de vérifier la correspondance exacte.
 *  2. UPCitemdb (offre d'essai gratuite) et Open Products Facts en repli, surtout pour les jeux importés.
 * Les réponses sont gardées en cache (30 jours si trouvé, 1 jour sinon) pour ménager les sources.
 */

export interface EanGame {
  ean: string;
  name: string;
  image?: string;
  publisher?: string;
  minPlayers?: number;
  maxPlayers?: number;
  minDuration?: number;
  maxDuration?: number;
  age?: number;
  url?: string;
  source: 'philibert' | 'upcitemdb' | 'openproductsfacts';
}

const PHILIBERT = 'https://www.philibertnet.com';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; LudothequeLumo/1.0; +https://ludovicfremaut.github.io/Ludotheque/)',
  'Accept-Language': 'fr-FR,fr;q=0.9',
  Accept: 'text/html,application/json',
};

export const digitsOf = (code: string) => code.replace(/\D/g, '');

/** EAN-13 et UPC-A (12 chiffres) désignent le même produit : 0 + UPC = EAN. */
export function sameCode(a: string, b: string) {
  const x = digitsOf(a).replace(/^0+/, '');
  const y = digitsOf(b).replace(/^0+/, '');
  return !!x && x === y;
}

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

async function get(url: string, timeoutMs = 8000): Promise<Response | null> {
  try {
    return await getStrict(url, timeoutMs);
  } catch {
    return null;
  }
}

/** Source injoignable, saturée ou en panne (à distinguer d'un « code absent »). */
export class SourceDown extends Error {}

/** Comme get(), mais lève SourceDown si la source ne répond pas correctement (réseau, 429, 5xx). */
async function getStrict(url: string, timeoutMs = 8000): Promise<Response | null> {
  let res: Response;
  try {
    res = await fetch(url, { headers: HEADERS, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    throw new SourceDown(String((e as Error)?.message ?? e));
  }
  if (res.ok) return res;
  if (res.status === 404) return null;
  throw new SourceDown(`HTTP ${res.status}`);
}

/* ---------------------------------------------------------------- Philibert */

/**
 * Fiches produit d'une page de résultats Philibert, avec l'EAN quand l'adresse le porte
 * (« /fr/matagot/46983-room-25-ultimate-3760146647572.html »).
 */
export function philibertResults(html: string): { url: string; ean?: string }[] {
  const seen = new Map<string, string | undefined>();
  for (const m of html.matchAll(/href="((?:https:\/\/www\.philibertnet\.com)?\/fr\/[^"/]+\/\d+-[^"]+?\.html)"/g)) {
    const url = m[1].startsWith('/') ? PHILIBERT + m[1] : m[1];
    if (!seen.has(url)) seen.set(url, /-(\d{8,14})\.html$/.exec(url)?.[1]);
  }
  return [...seen].map(([url, ean]) => ({ url, ean }));
}

const int = (s?: string) => (s ? parseInt(s, 10) : undefined);

/** Caractéristiques Philibert : « 2 à 4 joueurs », « à partir de 10 ans », « 30mn à 1h »… */
export function parseFeatures(labels: string[]): Partial<Omit<EanGame, "source">> {
  const game: Partial<Omit<EanGame, "source">> = {};
  for (const t of labels) {
    let m: RegExpExecArray | null;
    if (/joueur/i.test(t)) {
      if ((m = /(\d+)\s*(?:à|-)\s*(\d+)/.exec(t))) [game.minPlayers, game.maxPlayers] = [int(m[1]), int(m[2])];
      else if ((m = /(?:\+|plus)\s*de\s*(\d+)/i.exec(t))) [game.minPlayers, game.maxPlayers] = [int(m[1]), int(m[1])! * 2];
      else if ((m = /(\d+)/.exec(t))) game.minPlayers = game.maxPlayers = int(m[1]);
    } else if ((m = /partir de\s*(\d+)\s*ans/i.exec(t))) game.age = int(m[1]);
    else if (/\d\s*(?:mn|min|h)\b/i.test(t)) {
      // « moins de 30mn », « 30mn à 1h », « 1h à 2h », « plus de 2h »
      const mins = [...t.matchAll(/(\d+)\s*(mn|min|h)/gi)].map((x) => int(x[1])! * (/h/i.test(x[2]) ? 60 : 1));
      if (/moins/i.test(t)) [game.minDuration, game.maxDuration] = [Math.min(15, mins[0]), mins[0]];
      else if (/plus|\+/i.test(t)) [game.minDuration, game.maxDuration] = [mins[0], Math.round(mins[0] * 1.5)];
      else if (mins.length >= 2) [game.minDuration, game.maxDuration] = [mins[0], mins[1]];
      else if (mins.length) game.minDuration = game.maxDuration = mins[0];
    }
  }
  return game;
}

/** Lit une fiche produit Philibert : nom, jaquette, éditeur, joueurs, durée, âge, EAN. */
export function parsePhilibertProduct(html: string, url: string): Omit<EanGame, 'source'> & { gtin?: string } {
  const name = decode(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? '');
  const image = /property="og:image"\s+content="([^"]+)"/.exec(html)?.[1] ?? /content="([^"]+)"\s+property="og:image"/.exec(html)?.[1];
  const gtin = /"gtin(?:13)?"\s*:\s*"(\d{8,14})"/.exec(html)?.[1];
  const feature = (label: string) => {
    const re = new RegExp(`product-features__name[^>]*>\\s*${label}\\s*<\\/[^>]+>([\\s\\S]{0,400}?)<\\/(?:li|div|dd|tr)>`, 'i');
    const m = re.exec(html);
    return m ? decode(m[1]) : undefined;
  };
  const top = [...html.matchAll(/product-top-features__item-label[^>]*>([^<]+)/g)].map((m) => decode(m[1]));
  const game: Omit<EanGame, 'source'> & { gtin?: string } = { ean: gtin ?? '', name, url, gtin };
  if (image) game.image = image;
  const publisher = feature('[ÉE]diteur');
  if (publisher) game.publisher = publisher;
  Object.assign(game, parseFeatures(top));
  return game;
}

async function fromPhilibert(code: string): Promise<EanGame | null> {
  const res = await getStrict(`${PHILIBERT}/fr/recherche?search_query=${code}`);
  if (!res) return null;
  const results = philibertResults(await res.text());
  // La recherche est approximative : on ne garde que la fiche dont l'EAN est exactement celui scanné.
  let url = results.find((r) => r.ean && sameCode(r.ean, code))?.url;
  if (!url) {
    // Anciennes fiches sans EAN dans l'adresse : on vérifie le code sur les premières d'entre elles.
    const candidates = results.filter((r) => !r.ean).slice(0, 3);
    for (const c of candidates) {
      const page = await get(c.url);
      if (!page) continue;
      const html = await page.text();
      const g = parsePhilibertProduct(html, c.url);
      if (g.gtin && sameCode(g.gtin, code) && g.name) return { ...g, ean: code, source: 'philibert' };
    }
    return null;
  }
  const page = await get(url);
  if (!page) return null;
  const g = parsePhilibertProduct(await page.text(), url);
  if (!g.name) return null;
  delete g.gtin;
  return { ...g, ean: code, source: 'philibert' };
}

/* ------------------------------------------------------- bases publiques */

async function fromUpcItemDb(code: string): Promise<EanGame | null> {
  const res = await getStrict(`https://api.upcitemdb.com/prod/trial/lookup?upc=${code}`, 6000);
  if (!res) return null;
  const data = (await res.json()) as { code?: string; items?: { title?: string; brand?: string; images?: string[] }[] };
  const item = data.items?.[0];
  if (!item?.title) return null;
  return { ean: code, name: cleanTitle(item.title), publisher: item.brand || undefined, image: item.images?.[0], source: 'upcitemdb' };
}

async function fromOpenProductsFacts(code: string): Promise<EanGame | null> {
  const res = await getStrict(`https://world.openproductsfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_fr,brands,image_front_url`, 6000);
  if (!res) return null;
  const data = (await res.json()) as { status?: number; product?: { product_name?: string; product_name_fr?: string; brands?: string; image_front_url?: string } };
  const p = data.product;
  const name = p?.product_name_fr || p?.product_name;
  if (!data.status || !name) return null;
  return { ean: code, name: cleanTitle(name), publisher: p?.brands?.split(',')[0]?.trim() || undefined, image: p?.image_front_url, source: 'openproductsfacts' };
}

/** Retire le bruit des titres de bases marchandes (« Board Game », « Jeu de société », langues…). */
export function cleanTitle(t: string) {
  return decode(t)
    .replace(/\s*[-–|:,]?\s*(?:a\s+)?(?:strategy\s+)?(?:board|card)\s*game\b.*$/i, '')
    .replace(/\s*[-–|:,]?\s*jeu (?:de soci[ée]t[ée]|de cartes|de plateau)\b.*$/i, '')
    .replace(/\s*[([](?:fr|vf|en|version fran[çc]aise|french edition)[)\]]\s*$/i, '')
    .trim();
}

/* ----------------------------------------------------------------- entrée */

export type SourceName = 'philibert' | 'upcitemdb' | 'openproductsfacts';
/** Ce que chaque source a répondu, pour expliquer un échec à l'utilisateur. */
export type Tried = { source: SourceName; status: 'found' | 'absent' | 'down' }[];

async function probe(source: SourceName, run: () => Promise<EanGame | null>, tried: Tried) {
  try {
    const g = await run();
    tried.push({ source, status: g ? 'found' : 'absent' });
    return g;
  } catch {
    tried.push({ source, status: 'down' });
    return null;
  }
}

export async function lookupEanDetailed(raw: string, ctx?: ExecutionContext): Promise<{ game: EanGame | null; tried: Tried }> {
  const code = digitsOf(raw);
  if (code.length < 8 || code.length > 14) return { game: null, tried: [] };
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(`https://lumo.cache/ean-v2/${code.replace(/^0+/, '')}`);
  const hit = await cache.match(key);
  if (hit) return (await hit.json()) as { game: EanGame | null; tried: Tried };

  // Toutes les sources en parallèle (plus rapide) ; Philibert a la priorité car sa fiche est la plus complète.
  const tried: Tried = [];
  const [phil, upc, opf] = await Promise.all([
    probe('philibert', () => fromPhilibert(code), tried),
    probe('upcitemdb', () => fromUpcItemDb(code), tried),
    probe('openproductsfacts', () => fromOpenProductsFacts(code), tried),
  ]);
  const game = phil ?? upc ?? opf ?? null;
  const order: SourceName[] = ['philibert', 'upcitemdb', 'openproductsfacts'];
  tried.sort((a, b) => order.indexOf(a.source) - order.indexOf(b.source));
  const out = { game, tried };

  // Un « introuvable » n'est gardé en cache que si toutes les sources ont vraiment répondu.
  // (UPCitemdb, offre d'essai souvent saturée, ne bloque pas la mise en cache.)
  const complete = tried.every((t) => t.status !== 'down' || t.source === 'upcitemdb');
  if (game || complete) {
    const put = cache.put(key, new Response(JSON.stringify(out), { headers: { 'Cache-Control': `max-age=${game ? 2592000 : 86400}` } }));
    if (ctx) ctx.waitUntil(put);
    else await put;
  }
  return out;
}

export async function lookupEan(raw: string, ctx?: ExecutionContext): Promise<EanGame | null> {
  return (await lookupEanDetailed(raw, ctx)).game;
}

/* ------------------------------------------------ code inconnu : piste éditeur */

/** Nombre de chiffres communs en tête de deux codes. */
const commonPrefix = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};

export interface EanHints {
  publisher?: string;
  suggestions: SearchHitLite[];
}
export interface SearchHitLite {
  name: string;
  url?: string;
  ean?: string;
  image?: string;
}

/**
 * Quand aucun site ne connaît le code : son préfixe GS1 (7 à 9 premiers chiffres) identifie l'éditeur.
 * On retrouve l'éditeur via les fiches Philibert au préfixe identique, puis on propose ses jeux,
 * les plus proches du code d'abord (numéros attribués à la suite pour des sorties voisines).
 */
export async function eanHints(raw: string, search: (q: string) => Promise<SearchHitLite[]>): Promise<EanHints> {
  const code = digitsOf(raw);
  const res = await get(`${PHILIBERT}/fr/recherche?search_query=${code}`);
  if (!res) return { suggestions: [] };
  const html = await res.text();
  const near = philibertResults(html)
    .filter((r) => r.ean && commonPrefix(r.ean, code) >= 7)
    .sort((a, b) => commonPrefix(b.ean!, code) - commonPrefix(a.ean!, code) || Math.abs(Number(a.ean) - Number(code)) - Math.abs(Number(b.ean) - Number(code)));
  const brandSlug = near[0] && /\/fr\/([^/]+)\//.exec(near[0].url)?.[1];
  if (!brandSlug) return { suggestions: [] };
  // Nom lisible de l'éditeur : celui affiché sur une fiche, sinon le segment d'adresse.
  let publisher = brandSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const page = await get(near[0].url);
  if (page) publisher = parsePhilibertProduct(await page.text(), near[0].url).publisher ?? publisher;
  // Produits au code le plus proche (souvent la même gamme ou une autre édition), puis le reste de l'éditeur.
  const closeHits: SearchHitLite[] = [];
  for (const r of near.slice(0, 8)) {
    const m = /\/\d+-([a-z0-9-]+?)-\d{8,14}\.html$/.exec(r.url);
    const thumb = new RegExp(`src="([^"]+${r.ean}[^"]*\\.jpg)"`).exec(html)?.[1];
    if (m) closeHits.push({ name: m[1].replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), url: r.url, ean: r.ean, image: thumb?.replace('-large_default/', '-thickbox_default/') });
  }
  const titled = new Map([...html.matchAll(/product-card__title[^>]*href="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [m[1].startsWith('/') ? PHILIBERT + m[1] : m[1], decode(m[2])]));
  for (const h of closeHits) h.name = titled.get(h.url!) ?? h.name;
  const all = await search(publisher);
  const prefix = code.slice(0, 7);
  const dist = (h: SearchHitLite) => (h.ean?.startsWith(prefix) ? Math.abs(Number(h.ean) - Number(code)) : Number.MAX_SAFE_INTEGER);
  const ext = (h: SearchHitLite) => (/extension|expansion|pack|booster|promo|bandits?\b|tapis|playmat/i.test(h.name) ? 1 : 0);
  const mine = all.filter((h) => h.url?.includes(`/fr/${brandSlug}/`));
  // Jeux de base d'abord, chacun trié par proximité du code.
  const rest = (mine.length ? mine : all).filter((h) => !closeHits.some((c) => c.url === h.url)).sort((a, b) => ext(a) - ext(b) || dist(a) - dist(b));
  const suggestions = [...closeHits.filter((h) => !/sticker|insert|sleeve|pochette|rangement/i.test(h.name)), ...rest].slice(0, 12);
  return { publisher, suggestions };
}
