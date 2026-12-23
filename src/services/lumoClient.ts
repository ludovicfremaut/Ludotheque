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

export interface IdentifiedBox extends Partial<Game> {
  confidence?: number;
  /** true : produit exact trouvé en boutique (nom et jaquette officiels). */
  exact?: boolean;
  /** Produits proches quand Lumo n'est pas certain (base, édition, extension). */
  candidates?: OnlineHit[];
}

export async function identifyBox(endpoint: string, image: string): Promise<IdentifiedBox> {
  const res = await fetch(`${endpoint.replace(/\/$/, '')}/identify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Identification impossible');
  return data.game;
}

/** Jeu trouvé par code-barres via Lumo (boutiques françaises et bases publiques, sans clé). */
export interface EanHit extends Partial<Game> {
  name: string;
  url?: string;
  source?: string;
}

/** Code inconnu partout : éditeur déduit du préfixe du code et ses jeux, à choisir. */
export interface EanHints {
  publisher?: string;
  suggestions: OnlineHit[];
  /** Message affiché au-dessus des suggestions (sinon : message « code inconnu »). */
  title?: string;
  /** Réponse de chaque source interrogée, pour expliquer un échec. */
  tried?: EanTried;
}

/** Ce que chaque source a répondu pour un code-barres. */
export type EanTried = { source: string; status: 'found' | 'absent' | 'down' }[];

export async function lookupEanFull(endpoint: string, code: string): Promise<{ game: EanHit | null } & Partial<EanHints>> {
  const res = await fetch(`${endpoint.replace(/\/$/, '')}/ean?code=${encodeURIComponent(code)}`, { signal: AbortSignal.timeout(25000) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Recherche du code-barres impossible');
  return { game: data.game ?? null, publisher: data.publisher, suggestions: data.suggestions ?? [], tried: data.tried ?? [] };
}

export const lookupEanOnline = async (endpoint: string, code: string) => (await lookupEanFull(endpoint, code)).game;

/** Fiche pré-remplie par l'IA à partir du nom du jeu. */
export async function enrichByName(endpoint: string, name: string, publisher?: string): Promise<Partial<Game> & { confidence?: number }> {
  const res = await fetch(`${endpoint.replace(/\/$/, '')}/enrich`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, publisher }),
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Pré-remplissage impossible');
  return data.game;
}

/** Nouveautés Philibert en direct (jeux de société seulement), avec jaquette et lien d'achat. */
export async function fetchNews(endpoint: string): Promise<OnlineHit[]> {
  const res = await fetch(`${endpoint.replace(/\/$/, '')}/news`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('Nouveautés indisponibles');
  const { items = [] } = (await res.json()) as { items?: OnlineHit[] };
  return items.filter((i) => i.name && i.url && i.minPlayers && i.maxPlayers && i.minDuration);
}

/** Jeu trouvé en ligne par son nom (Philibert, repli BoardGameGeek). */
export interface OnlineHit extends Partial<Game> {
  name: string;
  url?: string;
  source: 'philibert' | 'bgg';
}

/** Résultats déjà reçus pendant la session : un retour arrière ou une recherche répétée s'affiche aussitôt. */
const searchCache = new Map<string, OnlineHit[]>();

export async function searchOnline(endpoint: string, q: string, signal?: AbortSignal): Promise<OnlineHit[]> {
  const key = q.trim().toLowerCase();
  const cached = searchCache.get(key);
  if (cached) return cached;
  const res = await fetch(`${endpoint.replace(/\/$/, '')}/search?q=${encodeURIComponent(q)}`, { signal: signal ?? AbortSignal.timeout(15000) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Recherche en ligne impossible');
  const items: OnlineHit[] = data.items ?? [];
  if (searchCache.size > 200) searchCache.clear();
  searchCache.set(key, items);
  return items;
}
