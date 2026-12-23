import { describe, expect, it } from 'vitest';
import { askOwnAi, listModels, type OwnAi } from './ownAi';

type Call = { method: string; url: string; headers: Record<string, string>; body: any };
const fake = (status: number, data: unknown) => {
  const calls: Call[] = [];
  return { calls, send: async (method: 'GET' | 'POST', url: string, headers: Record<string, string>, body?: unknown) => (calls.push({ method, url, headers, body }), { status, data }) };
};
const ai = (o: Partial<OwnAi>): OwnAi => ({ provider: 'mistral', key: 'k', model: 'm', ...o });
const IMG = 'data:image/jpeg;base64,AAAA';

describe('ma propre IA', () => {
  it('parle à Claude', async () => {
    const f = fake(200, { content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: ' Azul ! ' }] });
    expect(await askOwnAi(ai({ provider: 'anthropic' }), 's', [{ role: 'user', content: 'q' }], IMG, f.send)).toBe('Azul !');
    expect(f.calls[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(f.calls[0].headers['x-api-key']).toBe('k');
    expect(f.calls[0].body.messages[0].content[0].source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: 'AAAA' });
  });
  it('parle aux services compatibles OpenAI', async () => {
    const f = fake(200, { choices: [{ message: { content: 'ok' } }] });
    await askOwnAi(ai({ provider: 'autre', url: 'https://ia.example/v1/' }), 's', [{ role: 'user', content: 'q' }], undefined, f.send);
    expect(f.calls[0].url).toBe('https://ia.example/v1/chat/completions');
    expect(f.calls[0].headers.Authorization).toBe('Bearer k');
    expect(f.calls[0].body.messages).toEqual([{ role: 'system', content: 's' }, { role: 'user', content: 'q' }]);
    await expect(askOwnAi(ai({ provider: 'autre', url: 'http://ia.example' }), 's', [], undefined, f.send)).rejects.toThrow('https');
  });
  it('propose le modèle conseillé en premier et explique une clé refusée', async () => {
    const f = fake(200, { data: [{ id: 'codestral' }, { id: 'mistral-small-latest' }] });
    expect((await listModels(ai({}), f.send))[0]).toBe('mistral-small-latest');
    await expect(listModels(ai({}), fake(401, {}).send)).rejects.toThrow('Clé refusée');
  });
});
