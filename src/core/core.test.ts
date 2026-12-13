import { describe, expect, it } from 'vitest';
import catalog from '../data/catalog.json';
import { classify, draw, exportCsv, fromCatalog, importCsv, isValidEan, parseCsv, parseQuery, seeded, suggest, findByEan } from './index';
import type { CatalogGame, Game } from './types';

const games: Game[] = (catalog as CatalogGame[]).map((c) => fromCatalog(c));
const byName = (n: string) => games.find((g) => g.name === n)!;

describe('classification', () => {
  it('reconnaît un coopératif et un duel', () => {
    expect(classify(byName('Pandemic')).families).toContain('cooperatif');
    expect(classify(byName('7 Wonders Duel')).families).toContain('duel');
    expect(classify(byName('Brass: Birmingham')).weight).toBe('heavy');
    expect(classify(byName('Dobble')).duration).toBe('express');
  });
});

describe('suggestions', () => {
  it('respecte joueurs et durée', () => {
    const res = suggest(games, { players: 2, time: 30 });
    expect(res.length).toBeGreaterThan(0);
    for (const s of res) {
      expect(s.game.minPlayers).toBeLessThanOrEqual(2);
      expect(s.game.maxPlayers).toBeGreaterThanOrEqual(2);
      expect(s.game.minDuration).toBeLessThanOrEqual(35);
    }
  });
});

describe('tirage aléatoire', () => {
  it('est déterministe avec une graine et respecte les filtres', () => {
    const a = draw(games, { players: 8 }, 'equitable', [], [], seeded(42));
    const b = draw(games, { players: 8 }, 'equitable', [], [], seeded(42));
    expect(a?.id).toBe(b?.id);
    expect(a!.maxPlayers).toBeGreaterThanOrEqual(8);
  });
  it('renvoie null sans candidat', () => {
    expect(draw(games, { players: 40 }, 'equitable')).toBeNull();
  });
});

describe('CSV', () => {
  it('importe un export BGG', () => {
    const csv = 'objectname,objectid,minplayers,maxplayers,minplaytime,maxplaytime,yearpublished,avgweight,average,rating,own,wishlist\n"Azul",230802,2,4,30,45,2017,1.76,7.8,9,1,0\nGloom,1,1,4,60,120,2017,3.9,8.6,0,0,1';
    const { games: g } = importCsv(csv);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ name: 'Azul', minPlayers: 2, maxPlayers: 4, year: 2017, myRating: 9, status: 'owned' });
    expect(g[1].status).toBe('wishlist');
  });
  it('importe un export français avec plages', () => {
    const { games: g } = importCsv('Nom;Joueurs;Durée;Âge;Éditeur\n"Skyjo";2-8;30 min;8;Magilano');
    expect(g[0]).toMatchObject({ name: 'Skyjo', minPlayers: 2, maxPlayers: 8, minDuration: 30, age: 8, publisher: 'Magilano' });
  });
  it('fait un aller-retour export → import', () => {
    const back = importCsv(exportCsv(games.slice(0, 5))).games;
    expect(back.map((g) => g.name)).toEqual(games.slice(0, 5).map((g) => g.name));
    expect(parseCsv('a;"b;c"\n1;"x ""y"""')[1]).toEqual(['1', 'x "y"']);
  });
});

describe('Lumo', () => {
  it('comprend une demande en français', () => {
    const p = parseQuery('Un jeu coop pour 4 joueurs en 30 minutes ?');
    expect(p.criteria).toMatchObject({ players: 4, time: 30 });
    expect(p.criteria.families).toContain('cooperatif');
    expect(parseQuery('on est deux, surprends-moi').intent).toBe('random');
    expect(parseQuery('quelles nouveautés acheter chez Philibert').intent).toBe('news');
  });
});

describe('EAN', () => {
  it('valide et retrouve un code-barres', () => {
    expect(isValidEan('3558380045748')).toBe(true);
    expect(isValidEan('3558380045749')).toBe(false);
    expect(findByEan(catalog as CatalogGame[], '3558380045748')?.name).toBe('Splendor');
  });
});
