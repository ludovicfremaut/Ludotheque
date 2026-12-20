import type { CatalogGame, Game } from './types';
import { fold, slugify } from './util';

export function searchCatalog(catalog: CatalogGame[], q: string, limit = 8) {
  const f = fold(q.trim());
  if (!f) return [];
  return catalog
    .map((g) => {
      const n = fold(g.name);
      const s = n === f ? 100 : n.startsWith(f) ? 80 : n.includes(f) ? 60 : f.split(' ').every((w) => n.includes(w)) ? 40 : 0;
      return [g, s] as const;
    })
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([g]) => g);
}

export const findByEan = (catalog: CatalogGame[], ean: string) => {
  const d = ean.replace(/\D/g, '').replace(/^0+/, '');
  return catalog.find((g) => g.ean && g.ean.replace(/^0+/, '') === d);
};

/** Jeu du catalogue portant exactement ce nom (accents, casse et ponctuation ignorés). */
export function matchCatalogByName(catalog: CatalogGame[], name: string) {
  const s = slugify(name);
  return s ? catalog.find((g) => slugify(g.name) === s) : undefined;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) ? Number(v) : undefined);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, 6) : undefined);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/**
 * Fusionne une fiche trouvée par code-barres (boutique, données fiables) avec le pré-remplissage
 * de l'IA (complexité, catégories, description…) : la boutique a toujours le dernier mot.
 */
export function mergeFound(shop: Partial<Game>, ai: Record<string, unknown> = {}): Partial<Game> {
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
  for (const k of keep) if (shop[k] !== undefined && shop[k] !== '') set(k, shop[k] as never);
  return out;
}

export const isDuplicate = (games: Game[], candidate: Pick<Game, 'name' | 'ean'>) =>
  games.some((g) => (candidate.ean && g.ean === candidate.ean) || fold(g.name) === fold(candidate.name));

export function fromCatalog(c: CatalogGame, status: Game['status'] = 'owned'): Game {
  return { ...c, status, addedAt: new Date().toISOString() };
}

/** Liens d'achat : Philibert en premier, puis d'autres boutiques françaises. */
export function buyLinks(name: string) {
  const q = encodeURIComponent(name);
  return [
    { shop: 'Philibert', url: `https://www.philibertnet.com/fr/recherche?search_query=${q}` },
    { shop: 'Ludum', url: `https://www.ludum.fr/recherche?controller=search&s=${q}` },
    { shop: 'Play-in', url: `https://www.play-in.com/fr/recherche?q=${q}` },
    { shop: 'BoardGameGeek', url: `https://boardgamegeek.com/geeksearch.php?action=search&objecttype=boardgame&q=${q}` },
  ];
}
