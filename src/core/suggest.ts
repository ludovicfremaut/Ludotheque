import { classify } from './classify';
import type { Criteria, Game, Loan, Play } from './types';

export interface Suggestion {
  game: Game;
  /** 0 → 100 */
  score: number;
  reasons: string[];
  fits: boolean;
}

export function daysSince(date: string | undefined, now = Date.now()) {
  if (!date) return Infinity;
  return Math.floor((now - new Date(date).getTime()) / 86_400_000);
}

export function lastPlayed(gameId: string, plays: Play[]) {
  let last: string | undefined;
  for (const p of plays) if (p.gameId === gameId && (!last || p.date > last)) last = p.date;
  return last;
}

/** Jeux réellement sous la main : ceux qui sont prêtés ne sont ni proposés ni tirés au sort. */
export function atHome(games: Game[], loans: Loan[]) {
  const out = new Set(loans.filter((l) => !l.returnedAt).map((l) => l.gameId));
  return out.size ? games.filter((g) => !out.has(g.id)) : games;
}

/** Moteur de suggestion pondéré, 100 % local. */
export function scoreGame(game: Game, c: Criteria, plays: Play[] = [], now = Date.now()): Suggestion {
  const reasons: string[] = [];
  let score = 50;
  let fits = true;
  const cls = classify(game);

  if (c.players) {
    if (c.players < game.minPlayers || c.players > game.maxPlayers) {
      fits = false;
      score -= 40;
    } else if (game.bestPlayers && c.players === game.bestPlayers) {
      score += 18;
      reasons.push(`Idéal à ${c.players}`);
    } else {
      score += 10;
      reasons.push(`Jouable à ${c.players}`);
    }
  }

  if (c.time) {
    if (game.minDuration > c.time * 1.15) {
      fits = false;
      score -= 35;
    } else if (game.maxDuration <= c.time) {
      score += 12;
      reasons.push(`Tient en ${c.time} min`);
    } else {
      score += 4;
      reasons.push('Rentre de justesse');
    }
  }

  if (c.youngest && game.age && game.age > c.youngest) {
    fits = false;
    score -= 30;
  } else if (c.youngest) {
    score += 4;
  }

  if (c.weight) {
    if (cls.weight === c.weight) {
      score += 12;
      reasons.push('Bon niveau de complexité');
    } else score -= 8;
  }

  if (c.families?.length) {
    const hit = c.families.filter((f) => cls.families.includes(f));
    if (hit.length) {
      score += 10 + 4 * hit.length;
      reasons.push('Correspond à l’envie du moment');
    } else score -= 12;
  }

  const rating = game.myRating ?? game.rating;
  if (rating) score += (rating - 7) * 4;
  if (game.favorite) {
    score += 6;
    reasons.push('Un de vos coups de cœur');
  }

  const days = daysSince(lastPlayed(game.id, plays), now);
  if (days === Infinity) {
    score += 8;
    reasons.push('Jamais joué : à découvrir');
  } else if (days > 90) {
    score += 10;
    reasons.push(`Pas sorti depuis ${Math.round(days / 30)} mois`);
  } else if (days < 7) score -= 8;

  if (game.status === 'wishlist') score -= 5;
  return { game, score: Math.max(0, Math.min(100, Math.round(score))), reasons, fits };
}

export function suggest(games: Game[], c: Criteria, plays: Play[] = [], limit = 12): Suggestion[] {
  return games
    .filter((g) => g.status === 'owned' || (c.includeWishlist && g.status === 'wishlist'))
    .map((g) => scoreGame(g, c, plays))
    .filter((s) => s.fits)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
