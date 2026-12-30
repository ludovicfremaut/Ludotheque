import type { Game } from './types';
import { fold } from './util';

/** Consignes données à l'IA du téléphone ou à celle de l'utilisateur. */
export const COMPANION_SYSTEM = `Tu es Gobelune, le compagnon de table de l'application Ludothèque.
Tu parles français, avec chaleur et concision : 6 phrases maximum.
Tu conseilles uniquement des jeux présents dans les listes fournies, avec leur nom exact et leurs caractéristiques exactes. N'invente jamais un jeu ni un chiffre : si la liste ne convient pas, dis-le.
Tu ne parles que de jeux de société et de soirées jeux : décline gentiment tout autre sujet.
Ton public est familial : aucun propos haineux, sexuel, violent ou dangereux, même si on te le demande.
N'écris aucun lien : l'application les ajoute.`;

export const FICHE_PROMPT = (name: string, publisher?: string) => `Jeu de société : « ${name} »${publisher ? ` (éditeur : ${publisher})` : ''}.
Donne sa fiche. Réponds UNIQUEMENT avec un objet JSON, en français :
{"name": string, "confidence": nombre entre 0 et 1, "year": entier, "publisher": string, "minPlayers": entier, "maxPlayers": entier, "minDuration": minutes, "maxDuration": minutes, "age": entier, "complexity": nombre de 1 à 5, "categories": [string], "mechanics": [string], "description": "une phrase"}
Omets les champs que tu ne connais pas avec certitude. Si tu ne connais pas ce jeu, mets confidence à 0 et n'invente rien.`;

export const BOX_PROMPT = `Lis cette boîte de jeu de société. Un jeu de base, une édition et une extension sont des produits différents : ne simplifie jamais le titre.
Réponds UNIQUEMENT avec un objet JSON :
{"text": "tout le texte lisible, mot pour mot", "title": "titre complet exact avec ses mots d'édition ou d'extension", "name": "nom complet tel qu'il est vendu en France", "isExpansion": true si c'est une extension, sinon false}
Si tu ne vois pas de boîte de jeu, laisse les champs vides.`;

/** Un jeu par ligne, court pour tenir dans la mémoire d'un petit modèle. */
export function gameLines(games: (Pick<Game, 'name' | 'minPlayers' | 'maxPlayers' | 'complexity' | 'categories'> & { maxDuration?: number })[], max: number) {
  let out = '';
  for (const g of games) {
    const line = `- ${g.name} : ${g.minPlayers} à ${g.maxPlayers} joueurs${g.maxDuration ? `, ${g.maxDuration} min` : ''}${g.complexity ? `, complexité ${g.complexity}/5` : ''}${g.categories.length ? `, ${g.categories.slice(0, 3).join(', ')}` : ''}\n`;
    if (out.length + line.length > max) break;
    out += line;
  }
  return out;
}

/** Ajoute les liens d'achat des jeux cités : on ne laisse jamais l'IA écrire une adresse. */
export function withBuyLinks(text: string, items: { name: string; url: string }[]) {
  const clean = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, '').trim();
  const said = ` ${fold(clean).replace(/[^a-z0-9]+/g, ' ')} `;
  const cited = items.filter((i) => said.includes(` ${fold(i.name).replace(/[^a-z0-9]+/g, ' ').trim()} `)).slice(0, 5);
  return cited.length ? `${clean}\n\n${cited.map((i) => `• [${i.name.replace(/[[\]]/g, '')} chez Philibert](${i.url})`).join('\n')}` : clean;
}

export function parseJson(text: string): Record<string, unknown> {
  const m = /\{[\s\S]*\}/.exec(text.replace(/```(?:json)?/g, ''));
  try {
    return m ? (JSON.parse(m[0]) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Titre probable d'une boîte : les plus grandes lignes lues, dans l'ordre de lecture. */
export function boxTitle(lines: { text: string; height: number }[]) {
  const useful = lines.map((l) => ({ ...l, text: l.text.trim() })).filter((l) => /[\p{L}]{2}|\d/u.test(l.text));
  const max = Math.max(0, ...useful.map((l) => l.height));
  const big = useful.filter((l) => l.height >= max * 0.6).slice(0, 4);
  const tallest = useful.find((l) => l.height === max);
  return { title: big.map((l) => l.text).join(' ').slice(0, 80), name: (tallest?.text ?? '').slice(0, 80), text: useful.map((l) => l.text).join('\n').slice(0, 2000) };
}
