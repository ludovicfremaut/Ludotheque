import { FAMILY_LABEL } from './classify';
import type { Criteria, Family, WeightClass } from './types';
import { fold } from './util';

export type Intent = 'suggest' | 'random' | 'news' | 'stats' | 'forgotten' | 'help';

export interface ParsedQuery {
  intent: Intent;
  criteria: Criteria;
}

const WORD_NUM: Record<string, number> = {
  un: 1, une: 1, seul: 1, solo: 1, deux: 2, duo: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12,
};

const FAMILY_WORDS: [Family, RegExp][] = [
  ['cooperatif', /coop|ensemble|equipe contre le jeu/],
  ['ambiance', /ambiance|apero|party|fun|rigoler|delire|soiree entre amis/],
  ['strategie', /strateg|cerebral|reflechi|gros jeu|expert/],
  ['familial', /famil/],
  ['enfants', /enfant|gamin|petits|kids/],
  ['enquete', /enquete|deduction|mystere|escape/],
  ['cartes', /cartes?\b/],
  ['puzzle', /puzzle|tuiles?/],
  ['conflit', /bagarre|conflit|baston|affront|guerre/],
];

/** Compréhension locale (hors ligne) des demandes faites au compagnon. */
export function parseQuery(input: string): ParsedQuery {
  const q = fold(input);
  const criteria: Criteria = {};

  const players =
    q.match(/(\d+)\s*(?:joueurs?|personnes?|pers\b|potes|amis)/)?.[1] ??
    q.match(/\b(?:a|pour|on est)\s+(\d+)\b/)?.[1];
  if (players) criteria.players = parseInt(players, 10);
  else {
    const w = q.match(/\b(?:a|pour|on est|en)\s+(un|une|seul|solo|deux|duo|trois|quatre|cinq|six|sept|huit|neuf|dix|douze)\b/)?.[1];
    if (w) criteria.players = WORD_NUM[w];
    else if (/\ben duo\b|\ba deux\b|en couple|tete a tete/.test(q)) criteria.players = 2;
    else if (/\bsolo\b|tout seul|toute seule/.test(q)) criteria.players = 1;
  }

  const h = q.match(/(\d+)\s*h(?:eures?)?\s*(\d+)?/);
  const m = q.match(/(\d+)\s*(?:min|minutes?|mn)\b/);
  if (h) criteria.time = parseInt(h[1], 10) * 60 + (h[2] ? parseInt(h[2], 10) : 0);
  else if (m) criteria.time = parseInt(m[1], 10);
  else if (/rapide|vite|court|express|petit jeu|filler/.test(q)) criteria.time = 25;
  else if (/toute la soiree|long|epique/.test(q)) criteria.time = 180;
  else if (/soiree/.test(q)) criteria.time = 90;

  const age = q.match(/(\d+)\s*ans/);
  if (age) criteria.youngest = parseInt(age[1], 10);

  let weight: WeightClass | undefined;
  if (/leger|simple|facile|debutant|initier/.test(q)) weight = 'light';
  else if (/expert|complexe|costaud|gros jeu|cerebral/.test(q)) weight = 'heavy';
  if (weight) criteria.weight = weight;

  const families = FAMILY_WORDS.filter(([, re]) => re.test(q)).map(([f]) => f);
  if (families.length) criteria.families = families;

  let intent: Intent = 'suggest';
  if (/nouveaute|decouvr|nouveau|sortie|acheter|achat|philibert|offrir|cadeau|noel|a la mode|tendance/.test(q)) intent = 'news';
  else if (/hasard|au pif|surprend|tire|aleatoire|random|de decide|choisis pour moi/.test(q)) intent = 'random';
  else if (/combien|stat|bilan|champion|qui gagne/.test(q)) intent = 'stats';
  else if (/oubli|jamais joue|poussiere|ressortir/.test(q)) intent = 'forgotten';
  else if (/^(aide|help|\?)$|que sais.tu faire|tu fais quoi/.test(q)) intent = 'help';

  return { intent, criteria };
}

export function describeCriteria(c: Criteria) {
  const bits: string[] = [];
  if (c.players) bits.push(`${c.players} joueur${c.players > 1 ? 's' : ''}`);
  if (c.time) bits.push(`${c.time} min max`);
  if (c.youngest) bits.push(`dès ${c.youngest} ans`);
  if (c.weight) bits.push({ light: 'léger', medium: 'initié', heavy: 'expert' }[c.weight]);
  if (c.families?.length) bits.push(c.families.map((f) => FAMILY_LABEL[f].toLowerCase()).join(', '));
  return bits.join(' · ');
}
