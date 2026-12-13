import type { CatalogGame, Game } from './types';
import { fold } from './util';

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
