import { classify, FAMILY_LABEL } from './classify';
import type { Game, Play } from './types';

export function collectionStats(games: Game[], plays: Play[]) {
  const owned = games.filter((g) => g.status === 'owned');
  const famCount = new Map<string, number>();
  for (const g of owned) for (const f of classify(g).families) famCount.set(f, (famCount.get(f) ?? 0) + 1);
  const playCount = new Map<string, number>();
  for (const p of plays) playCount.set(p.gameId, (playCount.get(p.gameId) ?? 0) + 1);
  const minutes = plays.reduce((acc, p) => {
    const g = games.find((x) => x.id === p.gameId);
    return acc + (p.duration ?? (g ? (g.minDuration + g.maxDuration) / 2 : 0));
  }, 0);
  const winners = new Map<string, number>();
  for (const p of plays) if (p.winner) winners.set(p.winner, (winners.get(p.winner) ?? 0) + 1);
  const neverPlayed = owned.filter((g) => !playCount.has(g.id));
  return {
    owned: owned.length,
    wishlist: games.filter((g) => g.status === 'wishlist').length,
    plays: plays.length,
    hours: Math.round(minutes / 60),
    neverPlayed,
    families: [...famCount.entries()]
      .map(([k, v]) => ({ key: k, label: FAMILY_LABEL[k as keyof typeof FAMILY_LABEL], count: v }))
      .sort((a, b) => b.count - a.count),
    topPlayed: [...playCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, n]) => ({ game: games.find((g) => g.id === id)!, count: n }))
      .filter((x) => x.game),
    champions: [...winners.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5),
    avgComplexity: owned.length ? owned.reduce((a, g) => a + (g.complexity ?? 2), 0) / owned.length : 0,
  };
}
