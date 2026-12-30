import type { Classification, DurationClass, Family, Game, WeightClass } from './types';

export const DURATION_LABEL: Record<DurationClass, string> = {
  express: 'Express · moins de 20 min',
  court: 'Court · 20 à 45 min',
  moyen: 'Soirée · 45 à 90 min',
  long: 'Long · plus de 90 min',
};

export const WEIGHT_LABEL: Record<WeightClass, string> = {
  light: 'Léger',
  medium: 'Initié',
  heavy: 'Expert',
};

export const FAMILY_LABEL: Record<Family, string> = {
  cooperatif: 'Coopératif',
  ambiance: 'Ambiance',
  strategie: 'Stratégie',
  familial: 'Familial',
  enfants: 'Enfants',
  duel: 'Duel',
  solo: 'Solo',
  enquete: 'Enquête',
  cartes: 'Cartes',
  puzzle: 'Puzzle & tuiles',
  conflit: 'Affrontement',
};

export const FAMILY_EMOJI: Record<Family, string> = {
  cooperatif: '🤝',
  ambiance: '🎉',
  strategie: '♟️',
  familial: '🏡',
  enfants: '🧸',
  duel: '⚔️',
  solo: '🧘',
  enquete: '🔎',
  cartes: '🃏',
  puzzle: '🧩',
  conflit: '🛡️',
};

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const RULES: [Family, RegExp][] = [
  ['cooperatif', /coop|collabor|ensemble/],
  ['ambiance', /ambiance|party|apero|\bmots|mime|quiz|musique|rapidite|equipes|vote|association|bluff|devinette|adresse/],
  ['strategie', /strateg|expert|gestion|encheres|negociation|moteur|economie|civilisation|placement d.ouvriers|deckbuilding|developpement/],
  ['familial', /famil|parcours|course|hasard/],
  ['enfants', /enfant|kids|junior/],
  ['enquete', /enquete|deduction|escape|myster|energ|role.? cache/],
  ['cartes', /carte|plis|gestion de main|tarot|patience|defausse/],
  ['puzzle', /puzzle|tuile|pattern|abstrait|polyomino|casse-tete|mancala/],
  ['conflit', /conflit|combat|guerre|figurine|affrontement|controle de zone|territoire|militaire/],
];

export function durationClass(game: Pick<Game, 'minDuration' | 'maxDuration'>): DurationClass {
  const avg = (game.minDuration + game.maxDuration) / 2;
  if (avg < 20) return 'express';
  if (avg <= 45) return 'court';
  if (avg <= 90) return 'moyen';
  return 'long';
}

export function weightClass(game: Pick<Game, 'complexity' | 'age'>): WeightClass {
  const w = game.complexity ?? (game.age && game.age >= 14 ? 3 : game.age && game.age <= 8 ? 1.3 : 2);
  if (w < 2) return 'light';
  if (w < 3) return 'medium';
  return 'heavy';
}

/** Classement automatique : familles déduites des catégories, mécaniques et caractéristiques. */
export function classify(game: Game): Classification {
  const text = norm([...game.categories, ...game.mechanics, game.description ?? ''].join(' | '));
  const tagText = norm([...game.categories, ...game.mechanics].join(' | '));
  const families = new Set<Family>();
  for (const [family, re] of RULES) {
    // la description ne sert qu'aux familles peu ambiguës
    const source = family === 'cooperatif' || family === 'enquete' ? text : tagText;
    if (re.test(source)) families.add(family);
  }
  if (game.maxPlayers === 2 || /\bduel\b/.test(tagText)) families.add('duel');
  if (game.minPlayers === 1) families.add('solo');
  if ((game.age ?? 10) <= 6) families.add('enfants');
  const weight = weightClass(game);
  if (weight === 'heavy') families.add('strategie');
  if (weight === 'light' && game.maxPlayers >= 4 && !families.has('strategie')) families.add('familial');
  if (game.maxPlayers >= 8 && weight === 'light') families.add('ambiance');
  if (families.size === 0) families.add(weight === 'light' ? 'familial' : 'strategie');

  const profile = game.maxPlayers <= 1 ? 'solo' : game.maxPlayers === 2 ? 'duo' : game.maxPlayers <= 5 ? 'petit-groupe' : 'grand-groupe';
  return { duration: durationClass(game), weight, families: [...families], profile };
}

export type VignetteKind = Family | 'des';
/** Du type le plus parlant au plus général. */
const VIGNETTES: Family[] = ['enquete', 'cooperatif', 'enfants', 'conflit', 'puzzle', 'cartes', 'ambiance', 'strategie', 'familial'];

/** Dessin d'un jeu sans photo, d'après ses catégories. Marche aussi pour un jeu du catalogue aux données incomplètes. */
export function vignetteOf(game: Partial<Game>): VignetteKind {
  const text = norm([...(game.categories ?? []), ...(game.mechanics ?? [])].join(' | '));
  if (/\bdes\b/.test(text)) return 'des';
  const kind = VIGNETTES.find((f) => RULES.some(([family, re]) => family === f && re.test(text)));
  if (kind) return kind;
  if (game.maxPlayers === 2) return 'duel';
  if (game.maxPlayers === 1) return 'solo';
  return (game.age ?? 10) >= 14 ? 'strategie' : 'familial';
}

/** Regroupe la collection en « étagères » automatiques. */
export function shelves(games: Game[], by: 'family' | 'duration' | 'weight') {
  const map = new Map<string, Game[]>();
  for (const g of games) {
    const c = classify(g);
    const keys = by === 'family' ? c.families : by === 'duration' ? [c.duration] : [c.weight];
    for (const k of keys) map.set(k, [...(map.get(k) ?? []), g]);
  }
  return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
}
