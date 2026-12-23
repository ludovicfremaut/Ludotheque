import { classify } from './classify';
import { lastPlayed, daysSince, scoreGame } from './suggest';
import type { Criteria, Game, Play } from './types';

export type DrawMode = 'equitable' | 'oublies' | 'coups-de-coeur' | 'chaos';

export const DRAW_MODES: Record<DrawMode, { label: string; hint: string; emoji: string }> = {
  equitable: { label: 'Équitable', hint: 'Chaque jeu compatible a la même chance', emoji: '⚖️' },
  oublies: { label: 'Les oubliés', hint: 'Favorise les jeux qui prennent la poussière', emoji: '🕸️' },
  'coups-de-coeur': { label: 'Coups de cœur', hint: 'Favorise vos jeux les mieux notés', emoji: '💜' },
  chaos: { label: 'Chaos total', hint: 'Ignore tous les filtres. Que le dé décide.', emoji: '🌀' },
};

export type Rng = () => number;

/** Générateur déterministe (mulberry32) pour les tests et le « tirage du jour ». */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function weightFor(game: Game, mode: DrawMode, plays: Play[], now = Date.now()) {
  if (mode === 'equitable' || mode === 'chaos') return 1;
  if (mode === 'oublies') {
    const d = daysSince(lastPlayed(game.id, plays), now);
    return d === Infinity ? 6 : 1 + Math.min(d, 365) / 30;
  }
  const r = game.myRating ?? game.rating ?? 6.5;
  return Math.max(0.2, (r - 5) ** 2) * (game.favorite ? 2 : 1);
}

export function candidates(games: Game[], c: Criteria, mode: DrawMode, plays: Play[] = [], exclude: string[] = []) {
  const owned = games.filter((g) => g.status === 'owned' && !exclude.includes(g.id));
  if (mode === 'chaos') return owned;
  return owned.filter((g) => {
    if (!scoreGame(g, c, plays).fits) return false;
    if (!c.families?.length && !c.weight) return true;
    const cls = classify(g);
    return (!c.weight || cls.weight === c.weight) && (!c.families?.length || c.families.some((f) => cls.families.includes(f)));
  });
}

/** Tirage pondéré. Retourne null si aucun jeu ne correspond. */
export function draw(
  games: Game[],
  c: Criteria,
  mode: DrawMode = 'equitable',
  plays: Play[] = [],
  exclude: string[] = [],
  rng: Rng = Math.random,
): Game | null {
  const pool = candidates(games, c, mode, plays, exclude);
  if (!pool.length) return null;
  const weights = pool.map((g) => weightFor(g, mode, plays));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/** Ordre de passage pour l'animation (le gagnant en dernier). */
export function reel(pool: Game[], winner: Game, length = 24, rng: Rng = Math.random): Game[] {
  if (pool.length <= 1) return [winner];
  const out: Game[] = [];
  for (let i = 0; i < length - 1; i++) {
    let g = pool[Math.floor(rng() * pool.length)];
    if (out.length && g.id === out[out.length - 1].id) g = pool[(pool.indexOf(g) + 1) % pool.length];
    out.push(g);
  }
  out.push(winner);
  return out;
}

/** Tirage du jour : même résultat pour toute la journée. */
export function dailySeed(date = new Date()) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/** Tournoi : élimination par duels pour départager une shortlist. */
export function bracket(games: Game[], rng: Rng = Math.random): [Game, Game | null][] {
  const shuffled = [...games].sort(() => rng() - 0.5);
  const pairs: [Game, Game | null][] = [];
  for (let i = 0; i < shuffled.length; i += 2) pairs.push([shuffled[i], shuffled[i + 1] ?? null]);
  return pairs;
}
