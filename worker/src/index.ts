/**
 * Lumo — proxy Cloudflare Worker vers l'API Claude.
 * La clé API reste côté serveur : l'app web/mobile n'appelle que ce Worker.
 *
 *  POST /chat      { messages, collection }  → { text }
 *  POST /identify  { image (dataURL) }       → { game }
 */
import Anthropic from '@anthropic-ai/sdk';

interface Env {
  ANTHROPIC_API_KEY: string;
  ALLOWED_ORIGINS: string;
}

const MODEL = 'claude-opus-5-5';

const SYSTEM = `Tu es Lumo, le compagnon de table de l'application Ludothèque.
Tu parles français, avec chaleur et concision (8 lignes maximum sauf demande contraire).
Tu connais la collection de l'utilisateur (fournie en JSON) : appuie-toi dessus en priorité pour conseiller quoi jouer.
Pour les nouveautés et les idées d'achat : cherche sur le web les sorties récentes (moins de 12 mois),
propose 3 à 5 jeux absents de sa collection qui correspondent à ses goûts, avec pour chacun une phrase de pitch,
le nombre de joueurs, la durée, et un lien d'achat Philibert au format Markdown :
[Voir sur Philibert](https://www.philibertnet.com/fr/recherche?search_query=NOM+DU+JEU).
N'invente jamais un jeu : si tu n'es pas sûr qu'il existe, ne le cite pas.`;

function cors(origin: string | null, env: Env) {
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
  const ok = origin && (allowed.includes(origin) || origin.startsWith('http://localhost'));
  return {
    'Access-Control-Allow-Origin': ok ? origin! : allowed[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

const json = (data: unknown, headers: Record<string, string>, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const headers = cors(req.headers.get('Origin'), env);
    if (req.method === 'OPTIONS') return new Response(null, { headers });
    if (req.method !== 'POST') return json({ ok: true, name: 'Lumo' }, headers);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    const path = new URL(req.url).pathname;

    try {
      if (path.endsWith('/chat')) {
        const body = (await req.json()) as { messages: { role: 'user' | 'assistant'; content: string }[]; collection?: unknown };
        const messages = (body.messages ?? []).slice(-12).map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) }));
        const response = await client.beta.messages.create({
          model: MODEL,
          max_tokens: 16000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'medium' },
          system: [
            { type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } },
            { type: 'text', text: `Collection de l'utilisateur : ${JSON.stringify(body.collection ?? []).slice(0, 60000)}` },
          ],
          tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 4 }],
          messages,
        });
        if (response.stop_reason === 'refusal') return json({ text: 'Je ne peux pas répondre à cette demande.' }, headers);
        const text = response.content
          .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
          .map((b) => b.text)
          .join('');
        return json({ text }, headers);
      }

      if (path.endsWith('/identify')) {
        const { image } = (await req.json()) as { image: string };
        const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(image ?? '');
        if (!m) return json({ error: 'Image invalide' }, headers, 400);
        const response = await client.beta.messages.create({
          model: MODEL,
          max_tokens: 4000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: {
            effort: 'low',
            format: {
              type: 'json_schema',
              schema: {
                type: 'object',
                additionalProperties: false,
                required: ['name', 'confidence'],
                properties: {
                  name: { type: 'string' },
                  confidence: { type: 'number' },
                  year: { type: 'integer' },
                  publisher: { type: 'string' },
                  minPlayers: { type: 'integer' },
                  maxPlayers: { type: 'integer' },
                  minDuration: { type: 'integer' },
                  maxDuration: { type: 'integer' },
                  age: { type: 'integer' },
                  complexity: { type: 'number' },
                  categories: { type: 'array', items: { type: 'string' } },
                  mechanics: { type: 'array', items: { type: 'string' } },
                  description: { type: 'string' },
                },
              },
            },
          },
          messages: [
            {
              role: 'user',
              content: [
                { type: 'image', source: { type: 'base64', media_type: m[1] as 'image/jpeg', data: m[2] } },
                {
                  type: 'text',
                  text: "Identifie ce jeu de société à partir de la photo de sa boîte. Réponds en JSON, en français (catégories et mécaniques en français, description d'une phrase). confidence entre 0 et 1.",
                },
              ],
            },
          ],
        });
        const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text ?? '{}';
        return json({ game: JSON.parse(text) }, headers);
      }
      return json({ error: 'Route inconnue' }, headers, 404);
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) return json({ error: 'Lumo est très demandé, réessayez dans un instant.' }, headers, 429);
      if (e instanceof Anthropic.APIError) return json({ error: `Erreur API (${e.status})` }, headers, 502);
      return json({ error: 'Erreur inattendue' }, headers, 500);
    }
  },
};
