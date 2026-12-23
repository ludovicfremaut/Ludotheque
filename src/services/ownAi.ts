import { CapacitorHttp } from '@capacitor/core';
import { del, get, set } from 'idb-keyval';
import { isNative } from './native';

/**
 * « Ma propre IA » : l'utilisateur branche son compte Mistral, OpenAI, Claude ou tout service compatible.
 * La clé reste sur l'appareil, à part de la ludothèque : elle n'est ni exportée, ni dans la copie de secours,
 * et l'app parle directement au service choisi.
 */
export type Provider = 'mistral' | 'openai' | 'anthropic' | 'autre';
export interface OwnAi {
  provider: Provider;
  key: string;
  model: string;
  /** Adresse d'un service compatible OpenAI (fournisseur « autre »). */
  url?: string;
}

export const PROVIDERS: Record<Provider, { label: string; url: string; keys: string; prefer: RegExp }> = {
  mistral: { label: 'Mistral', url: 'https://api.mistral.ai/v1', keys: 'https://console.mistral.ai/api-keys', prefer: /^mistral-small-latest$/ },
  openai: { label: 'OpenAI (ChatGPT)', url: 'https://api.openai.com/v1', keys: 'https://platform.openai.com/api-keys', prefer: /^gpt-[\d.]+-mini$/ },
  anthropic: { label: 'Claude (Anthropic)', url: 'https://api.anthropic.com/v1', keys: 'https://platform.claude.com/settings/keys', prefer: /^claude-haiku/ },
  autre: { label: 'Autre service compatible OpenAI', url: '', keys: '', prefer: /./ },
};

const KEY = 'ludotheque:ma-propre-ia';
export const loadOwnAi = () => get<OwnAi>(KEY).catch(() => undefined);
export const saveOwnAi = (ai: OwnAi) => set(KEY, ai);
export const clearOwnAi = () => del(KEY);

type Http = (method: 'GET' | 'POST', url: string, headers: Record<string, string>, body?: unknown) => Promise<{ status: number; data: unknown }>;

/** Dans l'app, la requête part du téléphone lui-même : les services qui refusent les navigateurs marchent aussi. */
const http: Http = async (method, url, headers, body) => {
  if (isNative) {
    const r = await CapacitorHttp.request({ method, url, headers, data: body, connectTimeout: 15000, readTimeout: 60000 });
    return { status: r.status, data: typeof r.data === 'string' ? safeJson(r.data) : r.data };
  }
  const r = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
  return { status: r.status, data: safeJson(await r.text()) };
};
const safeJson = (s: string): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
};

const base = (ai: Pick<OwnAi, 'provider' | 'url'>) => {
  const url = (ai.provider === 'autre' ? (ai.url ?? '') : PROVIDERS[ai.provider].url).trim().replace(/\/+$/, '');
  if (!/^https:\/\/[^\s/]+/.test(url)) throw new Error('L’adresse du service doit commencer par https://');
  return url;
};
const headers = (ai: Pick<OwnAi, 'provider' | 'key'>): Record<string, string> => ({
  'Content-Type': 'application/json',
  ...(ai.provider === 'anthropic' ? { 'x-api-key': ai.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } : { Authorization: `Bearer ${ai.key}` }),
});

function check(r: { status: number; data: unknown }) {
  if (r.status === 401 || r.status === 403) throw new Error('Clé refusée par le service : vérifiez-la');
  if (r.status === 429 || r.status === 402) throw new Error('Votre compte IA n’a plus de crédit ou reçoit trop de demandes');
  if (r.status < 200 || r.status >= 300) throw new Error(`Votre service IA a répondu une erreur (${r.status})`);
  return r.data;
}

/** Vérifie la clé et renvoie les modèles du compte, le plus adapté en premier. */
export async function listModels(ai: Pick<OwnAi, 'provider' | 'key' | 'url'>, send: Http = http): Promise<string[]> {
  const data = check(await send('GET', `${base(ai)}/models`, headers(ai))) as { data?: { id?: unknown }[] };
  const ids = [...new Set((data.data ?? []).map((m) => m.id).filter((x): x is string => typeof x === 'string'))];
  if (!ids.length) throw new Error('Aucun modèle disponible sur ce compte');
  const best = PROVIDERS[ai.provider].prefer;
  return ids.sort((a, b) => Number(best.test(b)) - Number(best.test(a)));
}

export interface Turn {
  role: 'user' | 'assistant';
  content: string;
}

/** Une réponse du service de l'utilisateur. `image` : photo en data URL, jointe au dernier message. */
export async function askOwnAi(ai: OwnAi, system: string, turns: Turn[], image?: string, send: Http = http): Promise<string> {
  const claude = ai.provider === 'anthropic';
  const messages = turns.map((t, i) => {
    if (!image || i < turns.length - 1) return { role: t.role, content: t.content };
    const [, type = 'image/jpeg', data = ''] = /^data:([^;]+);base64,(.*)$/s.exec(image) ?? [];
    const picture = claude ? { type: 'image', source: { type: 'base64', media_type: type, data } } : { type: 'image_url', image_url: { url: image } };
    return { role: t.role, content: [picture, { type: 'text', text: t.content }] };
  });
  const r = claude
    ? await send('POST', `${base(ai)}/messages`, headers(ai), { model: ai.model, max_tokens: 4000, system, messages })
    : await send('POST', `${base(ai)}/chat/completions`, headers(ai), { model: ai.model, messages: [{ role: 'system', content: system }, ...messages] });
  const d = check(r) as { content?: { type: string; text?: string }[]; choices?: { message?: { content?: unknown } }[] };
  const raw = claude ? d.content?.filter((b) => b.type === 'text').map((b) => b.text).join('') : d.choices?.[0]?.message?.content;
  // Certains services renvoient une liste de morceaux au lieu d'un texte.
  const text = Array.isArray(raw) ? raw.map((p: { text?: string }) => p.text ?? '').join('') : raw;
  if (typeof text !== 'string' || !text.trim()) throw new Error('Votre service IA n’a rien répondu');
  return text.trim();
}
