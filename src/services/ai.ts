import { useSyncExternalStore } from 'react';
import { atHome, BOX_PROMPT, boxTitle, buyLinks, COMPANION_SYSTEM, FICHE_PROMPT, gameLines, ideas, matchBox, mergeFound, parseJson, parseQuery, suggest, withBuyLinks, type CatalogGame, type Game, type Loan, type Play } from '../core';
import { loadCatalog } from './catalog';
import { requireAiConsent } from './consent';
import { askService, enrichByName, identifyBox, SERVICE_URL, type BoxReading, type ChatMessage } from './online';
import { isNative, PhoneAi, type PhoneAiState } from './native';
import { askOwnAi, clearOwnAi, loadOwnAi, saveOwnAi, type OwnAi } from './ownAi';

/**
 * Quelle IA répond ?
 *  - own    : celle que l'utilisateur a branchée dans les Réglages (toujours prioritaire) ;
 *  - phone  : celle du téléphone, gratuite et privée (app des stores) ;
 *  - server : celle de l'éditeur, sur Cloudflare, réservée à la version web ;
 *  - none   : le moteur intégré, sans IA, qui marche partout.
 */
export type Engine = 'own' | 'phone' | 'server' | 'none';
interface AiState {
  own?: OwnAi;
  phone: PhoneAiState;
}

let state: AiState = { phone: 'unavailable' };
const listeners = new Set<() => void>();
const set = (patch: Partial<AiState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export async function initAi() {
  const [own, phone] = await Promise.all([loadOwnAi(), refreshPhone()]);
  set({ own, phone });
}
const refreshPhone = () => (isNative ? PhoneAi.status().then((r) => r.state, () => 'unavailable' as const) : Promise.resolve('unavailable' as const));

export const engineOf = (s: AiState): Engine => (s.own ? 'own' : isNative ? (s.phone === 'available' ? 'phone' : 'none') : SERVICE_URL ? 'server' : 'none');
export const engine = () => engineOf(state);
export function useAi() {
  const s = useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => state);
  return { ...s, engine: engineOf(s) };
}

export async function connectOwnAi(ai: OwnAi) {
  await saveOwnAi(ai);
  set({ own: ai });
}
export async function disconnectOwnAi() {
  await clearOwnAi();
  set({ own: undefined });
}
/** Android : télécharge l'IA du téléphone (Gemini Nano), à la demande de l'utilisateur. */
export async function preparePhoneAi() {
  set({ phone: 'downloading' });
  try {
    await PhoneAi.prepare();
  } finally {
    set({ phone: await refreshPhone() });
  }
}

/** Questions auxquelles le moteur intégré répond exactement : une petite IA ferait moins bien. */
const EXACT = new Set(['stats', 'forgotten', 'random', 'help']);

/** Réponse de l'IA active, ou `null` quand c'est au moteur intégré de répondre. */
export async function chat(messages: ChatMessage[], data: { games: Game[]; plays: Play[]; loans: Loan[] }): Promise<string | null> {
  const kind = engine();
  const question = messages.at(-1)?.content ?? '';
  if (kind === 'none') return null;
  const { intent, criteria } = parseQuery(question);
  // Une idée d'achat : on donne à l'IA des jeux récents du catalogue, pour qu'elle n'en invente pas.
  const found = intent === 'news' ? await loadCatalog().then((c) => ideas(c, data.games, kind === 'phone' ? 12 : 30), () => []) : [];
  const shop = found.map((c) => ({ name: c.name, url: buyLinks(c.name)[0].url }));
  const ideaLines = gameLines(found.map((c) => ({ name: c.name, minPlayers: c.minPlayers!, maxPlayers: c.maxPlayers!, maxDuration: c.maxDuration, categories: c.categories })), 2400);
  if (kind === 'server') {
    await requireAiConsent();
    return withBuyLinks(await askService(messages, data.games, ideaLines), shop);
  }
  if (kind === 'phone' && EXACT.has(intent)) return null;

  // Le petit modèle du téléphone n'a que quelques pages de mémoire : on ne lui donne que les jeux utiles.
  const small = kind === 'phone';
  const owned = atHome(data.games, data.loans).filter((g) => g.status === 'owned');
  const best = suggest(owned, criteria, data.plays, small ? 12 : 40).map((s) => s.game);
  const rest = small ? [] : owned.filter((g) => !best.includes(g));
  let context = `Jeux de l'utilisateur, les plus adaptés d'abord :\n${gameLines([...best, ...rest], small ? 1800 : 12000) || '(aucun)\n'}`;
  if (intent === 'news') {
    if (ideaLines) context += `\nJeux récents que l'utilisateur n'a pas, à lui proposer :\n${small ? ideaLines.slice(0, 1500) : ideaLines}`;
    else if (small) return null;
  }
  const history = messages.slice(small ? -3 : -10).map(({ role, content }) => ({ role, content: content.slice(0, small ? 400 : 3000) }));
  const text =
    kind === 'own'
      ? await askOwnAi(state.own!, `${COMPANION_SYSTEM}\n\n${context}`, history[0]?.role === 'assistant' ? history.slice(1) : history)
      : (await PhoneAi.generate({ system: COMPANION_SYSTEM, prompt: `${context}\n${history.map((m) => `${m.role === 'user' ? 'Utilisateur' : 'Gobelune'} : ${m.content}`).join('\n')}\nGobelune :` })).text;
  return withBuyLinks(text, shop);
}

/** Complète une fiche. L'IA du téléphone est trop petite pour connaître les jeux sans se tromper : elle s'abstient. */
export async function enrich(name: string, publisher?: string): Promise<Partial<Game> & { confidence?: number }> {
  const kind = engine();
  if (kind === 'server') {
    await requireAiConsent();
    return enrichByName(name, publisher);
  }
  if (kind === 'own') return parseJson(await askOwnAi(state.own!, 'Tu es un expert des jeux de société.', [{ role: 'user', content: FICHE_PROMPT(name, publisher) }])) as Partial<Game>;
  return { confidence: 0 };
}

/** Peut-on reconnaître une boîte en photo ? Oui dans l'app (lecture du texte par le téléphone), ou avec une IA. */
export const canIdentify = () => isNative || engine() !== 'none';

export interface IdentifiedBox {
  /** Titre lu sur la boîte. */
  title: string;
  /** Jeux du catalogue dont le nom figure sur la boîte, le plus complet d'abord. */
  candidates: CatalogGame[];
  /** Le premier candidat porte exactement le titre lu. */
  sure: boolean;
  /** Ce que l'IA sait du jeu, quand elle en est sûre. */
  guess?: Partial<Game>;
}

export async function identify(image: string): Promise<IdentifiedBox> {
  const text = (x: unknown) => (typeof x === 'string' ? x.trim().slice(0, 2000) : '');
  let read: BoxReading = {};
  if (engine() === 'server') {
    await requireAiConsent();
    read = await identifyBox(image);
  } else if (state.own) {
    read = parseJson(await askOwnAi(state.own, 'Tu lis les boîtes de jeux de société.', [{ role: 'user', content: BOX_PROMPT }], image).catch((e) => (isNative ? '' : Promise.reject(e))));
  }
  let box = { title: text(read.title), name: text(read.name), text: text(read.text) };
  // Lecture du titre par le téléphone, puis recherche dans le catalogue de l'app : rien n'est envoyé.
  if (!box.title && isNative) {
    read = {}; // les autres réponses de l'IA porteraient sur un jeu deviné
    box = boxTitle((await PhoneAi.readText({ image: image.replace(/^data:[^,]+,/, '') })).lines);
  }
  // Aucun titre lu : un nom donné par l'IA est alors une devinette (essai du 30/12/2026 : « Small World » annoncé « Scythe »).
  if (!box.title) return { title: '', candidates: [], sure: false };
  const { title } = box;
  // L'IA peut s'écarter du format demandé : mergeFound ne garde que des champs connus et bien formés.
  const guess = (read.confidence ?? 0) >= 0.5 ? mergeFound({ name: title }, read as Record<string, unknown>) : undefined;
  return { title, ...matchBox(await loadCatalog(), { ...box, expansion: read.isExpansion === true }), guess };
}
