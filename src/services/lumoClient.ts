import type { Game } from '../core';

/** Adresse du Lumo gratuit (Cloudflare Workers AI) utilisée quand aucune n'est saisie dans les Réglages. */
export const DEFAULT_LUMO_ENDPOINT: string = import.meta.env.VITE_LUMO_ENDPOINT || '';

/** Adresse effective : celle des Réglages, sinon l'adresse par défaut. */
export const resolveLumoEndpoint = (custom?: string) => (custom ?? '').trim() || DEFAULT_LUMO_ENDPOINT;

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

const compact = (games: Game[]) =>
  games.map((g) => ({ n: g.name, s: g.status, p: `${g.minPlayers}-${g.maxPlayers}`, d: g.maxDuration, w: g.complexity, r: g.myRating ?? g.rating, c: g.categories.slice(0, 3) }));

export async function askLumo(endpoint: string, messages: ChatMessage[], games: Game[]): Promise<string> {
  const res = await fetch(`${endpoint.replace(/\/$/, '')}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, collection: compact(games) }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Lumo est injoignable');
  return data.text;
}

export async function identifyBox(endpoint: string, image: string): Promise<Partial<Game> & { confidence?: number }> {
  const res = await fetch(`${endpoint.replace(/\/$/, '')}/identify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Identification impossible');
  return data.game;
}
