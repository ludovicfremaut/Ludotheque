/** Règles de quota sans dépendance à Cloudflare (testées par `npm test`). */

/** Neurones par million de tokens (entrée, sortie) : developers.cloudflare.com/workers-ai/platform/pricing */
const RATES: Record<string, [number, number]> = {
  '@cf/google/gemma-4-26b-a4b-it': [9091, 27273],
  '@cf/meta/llama-4-scout-17b-16e-instruct': [24545, 77273],
};

export const PERSON_LIMIT_MESSAGE = 'Vous avez utilisé toutes vos demandes à Gobelune pour aujourd’hui. Rendez-vous demain !';
export const TOTAL_LIMIT_MESSAGE = 'Gobelune a beaucoup travaillé aujourd’hui et se repose. Rendez-vous demain !';

export const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** Une box ou un téléphone en IPv6 change d'adresse dans le même /64 : on compte le réseau, pas l'adresse. */
export function networkOf(ip: string) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}

/** Consommation réelle d'une réponse, d'après les tokens annoncés par Workers AI. */
export function neuronsOf(model: string, out: unknown): number | undefined {
  const usage = (out as { usage?: { prompt_tokens?: number; completion_tokens?: number } } | null)?.usage;
  const rate = RATES[model];
  if (!usage || !rate || typeof usage.prompt_tokens !== 'number') return undefined;
  return (usage.prompt_tokens * rate[0] + (usage.completion_tokens ?? 0) * rate[1]) / 1_000_000;
}

export function verdict(q: { person: number; total: number; estimate: number; personLimit: number; totalLimit: number }): 'ok' | 'person' | 'total' {
  if (q.total + q.estimate > q.totalLimit) return 'total';
  if (q.person + q.estimate > q.personLimit) return 'person';
  return 'ok';
}

/** Estimation prudente avant l'appel : environ 3 caractères par token, plus la réponse la plus longue possible. */
export function estimateNeurons(model: string, chars: number, maxTokens: number, imageTokens = 0) {
  const [i, o] = RATES[model] ?? [25000, 80000];
  return ((chars / 3 + imageTokens) * i + maxTokens * o) / 1_000_000;
}

interface CompactGame { n?: unknown; s?: unknown; p?: unknown; d?: unknown; w?: unknown; r?: unknown; c?: unknown }

/** Collection en lignes courtes : trois fois moins de tokens que le JSON, donc trois fois plus de questions par jour. */
export function collectionLines(raw: unknown, max = 12000): string {
  if (!Array.isArray(raw)) return '';
  const order: Record<string, number> = { owned: 0, wishlist: 1, preordered: 1, sold: 2 };
  const games = (raw as CompactGame[]).filter((g) => g && typeof g.n === 'string').sort((a, b) => (order[String(a.s)] ?? 0) - (order[String(b.s)] ?? 0));
  let out = '';
  for (const g of games) {
    const line = [g.n, g.s === 'owned' || !g.s ? '' : g.s, g.p, g.d, g.w, g.r, Array.isArray(g.c) ? g.c.join('/') : ''].map((x) => String(x ?? '').replace(/[|\n]/g, ' ').slice(0, 80)).join('|') + '\n';
    if (out.length + line.length > max) break;
    out += line;
  }
  return out;
}
