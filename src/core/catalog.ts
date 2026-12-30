import type { CatalogGame, CatalogRow, Game } from './types';
import { fold, slugify } from './util';

/** Catalogue intégré (Wikidata, CC0) et ses index : des milliers de jeux, cherchés à chaque lettre tapée. */
export interface Catalog {
  games: CatalogGame[];
  /** Pour chaque jeu, ses noms sans accent, avec et sans espaces. */
  names: { game: CatalogGame; words: string; solid: string; main: boolean }[];
  eans: Map<string, CatalogGame>;
  exact: Map<string, CatalogGame>;
}

const words = (s: string) => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const solid = (s: string) => words(s).replaceAll(' ', '');
/** Un code UPC-A américain est un EAN-13 sans son zéro de tête. */
const bareEan = (e: string) => e.replace(/\D/g, '').replace(/^0+/, '');

export function buildCatalog(rows: CatalogRow[]): Catalog {
  const ids = new Set<string>();
  const games = rows.map((r): CatalogGame => {
    let id = slugify(r.n) || r.q.toLowerCase();
    if (ids.has(id)) id = `${id}-${r.y ?? r.q.toLowerCase()}`;
    if (ids.has(id)) id = `${id}-${r.q.toLowerCase()}`;
    ids.add(id);
    return { id, name: r.n, aliases: r.o ?? [], eans: r.e ?? [], year: r.y, minPlayers: r.p?.[0], maxPlayers: r.p?.[1], minDuration: r.d?.[0], maxDuration: r.d?.[1], age: r.a, categories: r.c ?? [] };
  });
  const names = games.flatMap((game) => [game.name, ...game.aliases].map((n, i) => ({ game, words: words(n), solid: solid(n), main: i === 0 })));
  const eans = new Map<string, CatalogGame>();
  for (const g of games) for (const e of g.eans) if (!eans.has(bareEan(e))) eans.set(bareEan(e), g);
  const exact = new Map<string, CatalogGame>();
  // Le nom principal l'emporte. Un nom porté par deux jeux (« Dune », 1979 et 2019) ne désigne personne : on fera choisir.
  const shared = new Map<string, Set<CatalogGame>>();
  const twins = new Set<string>();
  for (const n of names) {
    if (n.main) {
      if (exact.has(n.solid)) twins.add(n.solid);
      exact.set(n.solid, n.game);
    } else shared.set(n.solid, (shared.get(n.solid) ?? new Set()).add(n.game));
  }
  for (const [k, set] of shared) if (set.size === 1 && !exact.has(k) && !twins.has(k)) exact.set(k, [...set][0]);
  for (const k of twins) exact.delete(k);
  return { games, names, eans, exact };
}

/** Distance d'édition, arrêtée dès qu'elle dépasse `max`. */
function distance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...row) > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}

/** Recherche par nom, français ou étranger, tolérante aux accents, espaces et petites fautes. À égalité, le jeu le plus connu d'abord. */
export function searchCatalog(catalog: Catalog, q: string, limit = 8): CatalogGame[] {
  const w = words(q);
  const s = solid(q);
  if (!s) return [];
  const parts = w.split(' ');
  const scores = new Map<CatalogGame, number>();
  const keep = (g: CatalogGame, n: number) => n > (scores.get(g) ?? 0) && scores.set(g, n);
  for (const n of catalog.names) {
    const score = n.solid === s ? 100 : n.words.startsWith(`${w} `) ? 85 : n.solid.startsWith(s) ? 80 : ` ${n.words}`.includes(` ${w}`) ? 60 : s.length > 2 && n.solid.includes(s) ? 50 : parts.every((p) => ` ${n.words}`.includes(` ${p}`)) ? 40 : 0;
    if (score) keep(n.game, score - (n.main ? 0 : 3));
  }
  if (scores.size < 3 && s.length >= 5) {
    const max = s.length >= 9 ? 2 : 1;
    for (const n of catalog.names) if (!scores.has(n.game) && Math.min(distance(s, n.solid, max), distance(s, n.solid.slice(0, s.length), max)) <= max) keep(n.game, 20);
  }
  return [...scores].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([g]) => g); // tri stable : l'ordre du catalogue départage
}

export const findByEan = (catalog: Catalog, ean: string) => catalog.eans.get(bareEan(ean));

/** Jeux dont le code commence comme celui-ci : souvent le même éditeur. De simples pistes, à confirmer. */
export function sameMaker(catalog: Catalog, ean: string, limit = 8) {
  const start = (e: string) => e.replace(/\D/g, '').padStart(13, '0').slice(0, 8);
  const want = start(ean);
  return catalog.games.filter((g) => g.eans.some((e) => start(e) === want)).slice(0, limit);
}

/** Jeu du catalogue portant exactement ce nom (accents, casse et ponctuation ignorés), s'il est seul à le porter. */
export const matchCatalogByName = (catalog: Catalog, name: string) => catalog.exact.get(solid(name));

/** Mots sans valeur pour distinguer deux jeux. */
const NOISE = new Set('nouvelle edition vf version francaise fr jeu jeux societe de base le la les l d du des et the a an of un une en au aux'.split(' '));
/** Mots qui annoncent un autre produit que le jeu de base. */
const EDITION = new Set('extension extensions expansion expansions duel duo junior kids deluxe big box legacy anniversaire anniversary collector voyage travel mini geante jumbo'.split(' '));
const keyWords = (s: string) => words(s).split(' ').filter((x) => x && !NOISE.has(x));

/**
 * Retrouve un jeu d'après le texte lu sur sa boîte. Un jeu n'est proposé que si tous les mots de son nom y figurent,
 * et le nom le plus complet gagne (« Azul Duel » avant « Azul »). `sure` : ce nom couvre aussi tout le titre lu,
 * et rien d'autre sur la boîte n'annonce une extension, une autre édition ou un jeu plus précis.
 * Un jeu de base, une édition et une extension sont des produits différents : sans certitude, on fait choisir.
 */
export function matchBox(catalog: Catalog, read: { text: string; title: string; name: string; expansion?: boolean }, limit = 8): { candidates: CatalogGame[]; sure: boolean } {
  const seen = new Set(words([read.text, read.title, read.name].join(' ')).split(' '));
  const title = new Set([...keyWords(read.title), ...keyWords(read.name)]);
  const scores = new Map<CatalogGame, number>();
  const longest = new Map<CatalogGame, string[]>();
  for (const n of catalog.names) {
    const k = keyWords(n.words);
    if (!k.length || !k.every((x) => seen.has(x))) continue;
    // Les mots du titre comptent ; un mot perdu dans le petit texte (« risque », « carte ») ne suffit pas.
    const inTitle = k.filter((x) => title.has(x)).length;
    if (inTitle && k.length > (longest.get(n.game)?.length ?? 0)) longest.set(n.game, k);
    if (inTitle) scores.set(n.game, Math.max(scores.get(n.game) ?? 0, inTitle * 10 + k.join('').length / 10 - (k.length - inTitle)));
  }
  const found = [...scores].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  const wanted = [read.title, read.name].filter(Boolean).map((t) => matchCatalogByName(catalog, t));
  const best = longest.get(found[0]) ?? [];
  const other = found.slice(1).some((g) => longest.get(g)!.some((x) => !best.includes(x)));
  const edition = [...seen].some((x) => EDITION.has(x) && !best.includes(x));
  const sure = !!found[0] && wanted.length > 0 && wanted.every((g) => g === found[0]) && !other && !edition && !read.expansion;
  // Rien de complet : le titre lu, cherché comme si on l'avait tapé.
  const near = [read.title, read.name].filter(Boolean).flatMap((t) => searchCatalog(catalog, t, 4));
  return { candidates: [...new Set([...found, ...near])].slice(0, limit), sure };
}

/** Caractéristiques que le catalogue ne connaît pas pour ce jeu, à lire sur la boîte. */
export function unknownFacts(c: CatalogGame) {
  return [!c.minPlayers && 'le nombre de joueurs', !c.minDuration && 'la durée', !c.age && 'l’âge'].filter((x): x is string => !!x);
}

/** Fiche tirée du catalogue, sans champ vide : les valeurs inconnues restent absentes, et seul un code scanné est repris. */
export function sheetOf(c: CatalogGame, ean?: string): Partial<Game> {
  const { id, name, year, minPlayers, maxPlayers, minDuration, maxDuration, age, categories } = c;
  const sheet = { id, name, year, minPlayers, maxPlayers, minDuration, maxDuration, age, categories, ean };
  return Object.fromEntries(Object.entries(sheet).filter(([, v]) => v !== undefined));
}

/** Idées à découvrir : jeux récents du catalogue que l'on n'a pas, les plus proches de ses goûts d'abord. */
export function ideas(catalog: Catalog, games: Pick<Game, 'name' | 'categories'>[], limit = 30, year = new Date().getFullYear()) {
  const have = new Set(games.map((g) => matchCatalogByName(catalog, g.name)));
  const names = new Set(games.map((g) => solid(g.name)));
  const taste = new Map<string, number>();
  for (const g of games) for (const c of new Set(g.categories.map(fold))) taste.set(c, (taste.get(c) ?? 0) + 1);
  return catalog.games
    .filter((c) => c.year && c.year >= year - 3 && c.year <= year && c.minPlayers && !c.categories.some((x) => /^(Extension|Gamme|Cartes à collectionner|Jeu de rôle)$/.test(x)) && !have.has(c) && !names.has(solid(c.name)))
    .map((c) => [c, c.categories.reduce((n, x) => n + (taste.get(fold(x)) ?? 0), 0) / Math.max(1, c.categories.length)] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([c]) => c);
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) ? Number(v) : undefined);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, 6) : undefined);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/**
 * Fusionne une fiche trouvée par code-barres (base publique) avec le pré-remplissage
 * de l'IA (complexité, catégories, description…) : la base a toujours le dernier mot.
 */
export function mergeFound(known: Partial<Game>, ai: Record<string, unknown> = {}): Partial<Game> {
  const out: Partial<Game> = {};
  const set = <K extends keyof Game>(k: K, v: Game[K] | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  set('name', str(ai.name));
  set('year', num(ai.year));
  set('publisher', str(ai.publisher));
  set('minPlayers', num(ai.minPlayers));
  set('maxPlayers', num(ai.maxPlayers));
  set('minDuration', num(ai.minDuration));
  set('maxDuration', num(ai.maxDuration));
  set('age', num(ai.age));
  const w = num(ai.complexity);
  set('complexity', w && w <= 5 ? Math.round(w * 10) / 10 : undefined);
  set('categories', strs(ai.categories));
  set('mechanics', strs(ai.mechanics));
  set('description', str(ai.description));
  const keep = ['name', 'ean', 'image', 'publisher', 'minPlayers', 'maxPlayers', 'minDuration', 'maxDuration', 'age'] as const;
  for (const k of keep) if (known[k] !== undefined && known[k] !== '') set(k, known[k] as never);
  return out;
}

export const isDuplicate = (games: Game[], candidate: Pick<Game, 'name' | 'ean'>) =>
  games.some((g) => (candidate.ean && g.ean === candidate.ean) || fold(g.name) === fold(candidate.name));

/** Liens d'achat : de simples recherches ouvertes dans le navigateur. L'app ne lit rien chez les marchands. */
export function buyLinks(name: string) {
  const q = encodeURIComponent(name);
  return [
    { shop: 'Philibert', url: `https://www.philibertnet.com/fr/recherche?search_query=${q}` },
    { shop: 'Ludum', url: `https://www.ludum.fr/recherche?controller=search&s=${q}` },
    { shop: 'Play-in', url: `https://www.play-in.com/fr/recherche?q=${q}` },
  ];
}

/** Seules les images de la personne (photos enregistrées sur l'appareil) s'affichent : rien n'est chargé chez un tiers. */
export const ownImage = (image?: string) => (image && /^(data|blob):/.test(image) ? image : undefined);
