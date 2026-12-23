import { describe, expect, it } from 'vitest';
import { mirroredStorage, type BackupFile, type StorageAdapter } from './storage';

const memory = () => {
  const m = new Map<string, unknown>();
  const s: StorageAdapter = { load: async (k) => m.get(k) as never, save: async (k, v) => void m.set(k, v) };
  return { m, s };
};
const disk = () => {
  const f = new Map<string, string>();
  return { f, file: (k: string): BackupFile => ({ read: async () => f.get(k), write: async (t) => void f.set(k, t) }) };
};
const tick = () => new Promise((r) => setTimeout(r, 5));

describe('sauvegarde de l’app des stores', () => {
  it('recopie dans un fichier et le relit quand iOS a vidé la base', async () => {
    const a = memory();
    const d = disk();
    const s = mirroredStorage(a.s, d.file, 60_000);
    await s.save('k', { games: [1] });
    await s.save('k', { games: [1, 2] });
    expect(d.f.size).toBe(0); // écriture groupée
    s.flush!();
    await tick();
    expect(d.f.get('k')).toBe('{"games":[1,2]}');
    a.m.clear();
    expect(await s.load('k')).toEqual({ games: [1, 2] });
  });
  it('préfère la base et résiste à un fichier abîmé ou absent', async () => {
    const a = memory();
    const d = disk();
    const s = mirroredStorage(a.s, d.file, 60_000);
    expect(await s.load('k')).toBeUndefined();
    d.f.set('k', '{"games":[');
    expect(await s.load('k')).toBeUndefined();
    a.m.set('k', { ok: true });
    expect(await s.load('k')).toEqual({ ok: true });
  });
});
