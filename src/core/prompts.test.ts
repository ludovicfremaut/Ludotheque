import { describe, expect, it } from 'vitest';
import { boxTitle, gameLines, parseJson, withBuyLinks } from './prompts';

describe('IA du téléphone', () => {
  it('retrouve le titre d’une boîte d’après la taille des lettres', () => {
    const r = boxTitle([
      { text: 'Days of Wonder', height: 0.02 },
      { text: 'Les Aventuriers', height: 0.1 },
      { text: 'du Rail', height: 0.08 },
      { text: 'Europe', height: 0.07 },
      { text: '2-5', height: 0.02 },
    ]);
    expect(r.title).toBe('Les Aventuriers du Rail Europe');
    expect(r.name).toBe('Les Aventuriers');
    expect(r.text).toContain('Days of Wonder');
    expect(boxTitle([])).toEqual({ title: '', name: '', text: '' });
  });
  it('n’affiche que les liens de la boutique, jamais ceux écrits par l’IA', () => {
    const items = [{ name: 'Azul', url: 'https://www.philibertnet.com/a' }, { name: 'Azul Duel', url: 'https://www.philibertnet.com/b' }];
    const out = withBuyLinks('Essayez [Azul](https://faux.example/x) !', items);
    expect(out).toContain('(https://www.philibertnet.com/a)');
    expect(out).not.toContain('faux.example');
    expect(out).not.toContain('Azul Duel');
    expect(withBuyLinks('Rien', items)).toBe('Rien');
  });
  it('reste court et lit le JSON entouré de texte', () => {
    const g = { name: 'Azul', minPlayers: 2, maxPlayers: 4, maxDuration: 45, categories: ['Abstrait'] };
    expect(gameLines(Array(500).fill(g), 600).length).toBeLessThanOrEqual(600);
    expect(parseJson('Voici : ```json\n{"name":"Azul"}\n```')).toEqual({ name: 'Azul' });
    expect(parseJson('non')).toEqual({});
  });
});
