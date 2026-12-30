import type { Game } from '../core';

/** Service en ligne de l'éditeur, fixé à la fabrication : IA de la version web et signalements. */
export const SERVICE_URL: string = (import.meta.env.VITE_SERVICE_URL || '').replace(/\/$/, '');

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  /** Réponse écrite par une IA (et non par le moteur intégré) : elle peut être signalée. */
  ai?: boolean;
}

async function post<T>(path: string, body: unknown, failure: string, timeout = 45000): Promise<T> {
  const res = await fetch(`${SERVICE_URL}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? failure);
  return data;
}

const compact = (games: Game[]) =>
  games.map((g) => ({ n: g.name, s: g.status, p: `${g.minPlayers}-${g.maxPlayers}`, d: g.maxDuration, w: g.complexity, r: g.myRating, c: g.categories.slice(0, 3) }));

/** `ideas` : jeux du catalogue à proposer quand la question porte sur un achat, une ligne chacun. */
export const askService = async (messages: ChatMessage[], games: Game[], ideas: string) =>
  (await post<{ text: string }>('chat', { messages: messages.slice(-12).map(({ role, content }) => ({ role, content })), collection: compact(games), ideas }, 'Le service est injoignable')).text;

/** Signale une réponse déplacée ou fausse de l'IA, sans quitter l'app. */
export const reportAnswer = (question: string, text: string) => post('report', { question, text }, 'Signalement impossible', 15000);

/** Ce qu'une IA a lu sur la photo d'une boîte. */
export interface BoxReading extends Partial<Game> {
  title?: string;
  text?: string;
  isExpansion?: boolean;
  confidence?: number;
}
export const identifyBox = async (image: string) => (await post<{ game: BoxReading }>('identify', { image }, 'Identification impossible')).game;

/** Fiche pré-remplie par l'IA à partir du nom du jeu. */
export const enrichByName = async (name: string, publisher?: string) =>
  (await post<{ game: Partial<Game> & { confidence?: number } }>('enrich', { name, publisher }, 'Pré-remplissage impossible', 30000)).game;
