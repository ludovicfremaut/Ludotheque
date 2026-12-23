import { useSyncExternalStore } from 'react';
import { BOX_PROMPT, boxTitle, FICHE_PROMPT, fold, gameLines, LUMO_SYSTEM, parseJson, parseQuery, suggest, withBuyLinks, atHome, type Game, type Loan, type Play } from '../core';
import { requireAiConsent } from './consent';
import { askLumo, enrichByName, fetchNews, identifyBox, LUMO_ENDPOINT, matchBox, type ChatMessage, type IdentifiedBox } from './lumoClient';
import { isNative, PhoneAi, type PhoneAiState } from './native';
import { askOwnAi, clearOwnAi, loadOwnAi, saveOwnAi, type OwnAi } from './ownAi';

/**
 * Quelle IA répond ?
 *  - own    : celle que l'utilisateur a branchée dans les Réglages (toujours prioritaire) ;
 *  - phone  : celle du téléphone, gratuite et privée (app des stores) ;
 *  - server : Lumo sur Cloudflare, réservée à la version web ;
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

export const engineOf = (s: AiState): Engine => (s.own ? 'own' : isNative ? (s.phone === 'available' ? 'phone' : 'none') : LUMO_ENDPOINT ? 'server' : 'none');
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
  if (kind === 'server') {
    await requireAiConsent();
    return askLumo(LUMO_ENDPOINT, messages, data.games);
  }
  const { intent, criteria } = parseQuery(question);
  if (kind === 'phone' && EXACT.has(intent)) return null;

  // Le petit modèle du téléphone n'a que quelques pages de mémoire : on ne lui donne que les jeux utiles.
  const small = kind === 'phone';
  const owned = atHome(data.games, data.loans).filter((g) => g.status === 'owned');
  const best = suggest(owned, criteria, data.plays, small ? 12 : 40).map((s) => s.game);
  const rest = small ? [] : owned.filter((g) => !best.includes(g));
  let context = `Jeux de l'utilisateur, les plus adaptés d'abord :\n${gameLines([...best, ...rest], small ? 1800 : 12000) || '(aucun)\n'}`;
  let shop: { name: string; url: string }[] = [];
  if (intent === 'news' && LUMO_ENDPOINT) {
    const have = new Set(data.games.map((g) => fold(g.name)));
    const news = (await fetchNews(LUMO_ENDPOINT).catch(() => [])).filter((n) => !have.has(fold(n.name))).slice(0, small ? 12 : 30);
    shop = news.map((n) => ({ name: n.name, url: n.url! }));
    if (news.length) context += `\nNouveautés en vente chez Philibert :\n${gameLines(news.map((n) => ({ name: n.name, minPlayers: n.minPlayers!, maxPlayers: n.maxPlayers!, maxDuration: n.maxDuration ?? n.minDuration!, categories: [] })), 1500)}`;
    else if (small) return null;
  }
  const history = messages.slice(small ? -3 : -10).map(({ role, content }) => ({ role, content: content.slice(0, small ? 400 : 3000) }));
  const text =
    kind === 'own'
      ? await askOwnAi(state.own!, `${LUMO_SYSTEM}\n\n${context}`, history[0]?.role === 'assistant' ? history.slice(1) : history)
      : (await PhoneAi.generate({ system: LUMO_SYSTEM, prompt: `${context}\n${history.map((m) => `${m.role === 'user' ? 'Utilisateur' : 'Lumo'} : ${m.content}`).join('\n')}\nLumo :` })).text;
  return withBuyLinks(text, shop);
}

/** Complète une fiche. L'IA du téléphone est trop petite pour connaître les jeux sans se tromper : elle s'abstient. */
export async function enrich(name: string, publisher?: string): Promise<Partial<Game> & { confidence?: number }> {
  const kind = engine();
  if (kind === 'server') {
    await requireAiConsent();
    return enrichByName(LUMO_ENDPOINT, name, publisher);
  }
  if (kind === 'own') return parseJson(await askOwnAi(state.own!, 'Tu es un expert des jeux de société.', [{ role: 'user', content: FICHE_PROMPT(name, publisher) }])) as Partial<Game>;
  return { confidence: 0 };
}

/** Peut-on reconnaître une boîte en photo ? Oui dans l'app (lecture du texte par le téléphone), ou avec une IA. */
export const canIdentify = () => !!LUMO_ENDPOINT && (isNative || engine() !== 'none');

export async function identify(image: string): Promise<IdentifiedBox> {
  if (engine() === 'server') {
    await requireAiConsent();
    return identifyBox(LUMO_ENDPOINT, image);
  }
  let read = { title: '', name: '', text: '' };
  if (state.own) {
    const g = parseJson(await askOwnAi(state.own, 'Tu lis les boîtes de jeux de société.', [{ role: 'user', content: BOX_PROMPT }], image).catch((e) => (isNative ? '' : Promise.reject(e))));
    const s = (x: unknown) => (typeof x === 'string' ? x.slice(0, 2000) : '');
    read = { title: s(g.title), name: s(g.name), text: s(g.text) };
  }
  // Lecture du titre sur le téléphone : rien n'est envoyé, sauf le texte lu pour chercher le jeu en boutique.
  if (!read.title && !read.name && isNative) read = boxTitle((await PhoneAi.readText({ image: image.replace(/^data:[^,]+,/, '') })).lines);
  if (!read.title && !read.name) return { name: '' };
  const { candidates } = await matchBox(LUMO_ENDPOINT, read);
  return { name: read.title || read.name, exact: false, candidates };
}
