import { describe, expect, it } from 'vitest';
import { collectionLines, estimateNeurons, networkOf, neuronsOf, verdict } from './quota-core';

const GEMMA = '@cf/google/gemma-4-26b-a4b-it';

describe('quota de Lumo', () => {
  it('ne dépasse jamais le plafond gratuit, puis la part de chacun', () => {
    const base = { estimate: 100, personLimit: 1500, totalLimit: 9000 };
    expect(verdict({ ...base, person: 0, total: 0 })).toBe('ok');
    expect(verdict({ ...base, person: 1400, total: 1400 })).toBe('ok');
    expect(verdict({ ...base, person: 1401, total: 1401 })).toBe('person');
    expect(verdict({ ...base, person: 0, total: 8901 })).toBe('total');
  });
  it('compte les neurones réels', () => {
    expect(neuronsOf(GEMMA, { usage: { prompt_tokens: 1_000_000, completion_tokens: 0 } })).toBe(9091);
    expect(neuronsOf(GEMMA, { usage: { prompt_tokens: 0, completion_tokens: 1_000_000 } })).toBe(27273);
    expect(neuronsOf(GEMMA, { response: 'x' })).toBeUndefined();
    expect(estimateNeurons(GEMMA, 3000, 500)).toBeGreaterThan(neuronsOf(GEMMA, { usage: { prompt_tokens: 800, completion_tokens: 400 } })!);
  });
  it('regroupe les adresses IPv6 d’un même foyer', () => {
    expect(networkOf('82.1.2.3')).toBe('82.1.2.3');
    expect(networkOf('2a01:e0a:0b1:c2d0:aaaa:bbbb:cccc:dddd')).toBe(networkOf('2a01:e0a:b1:c2d0:1:2:3:4'));
    expect(networkOf('2a01:db8::1')).toBe('2a01:db8:0:0');
  });
  it('résume la collection en gardant d’abord les jeux possédés', () => {
    const rows = [{ n: 'Vendu', s: 'sold', p: '2-4', d: 30 }, { n: 'Azul', s: 'owned', p: '2-4', d: 45, w: 1.8, c: ['Abstrait', 'Tuiles'] }];
    expect(collectionLines(rows).split('\n')[0]).toBe('Azul||2-4|45|1.8||Abstrait/Tuiles');
    expect(collectionLines(Array(5000).fill(rows[1]), 1000).length).toBeLessThanOrEqual(1000);
    expect(collectionLines('n’importe quoi')).toBe('');
  });
});
