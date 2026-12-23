import { describe, expect, it } from 'vitest';
import catalog from '../data/catalog.json';
import { atHome, candidates, classify, decodeCsv, draw, lastMonths, localDay, minutesLabel, exportCsv, fromCatalog, importCsv, isValidEan, parseCsv, parseQuery, seeded, suggest, findByEan, matchCatalogByName, mergeFound } from './index';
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
    expect(isValidEan('3558380020974')).toBe(true);
    expect(isValidEan('3558380020975')).toBe(false);
    expect(findByEan(catalog as CatalogGame[], '3558380020974')?.name).toBe('Splendor');
    // Chaque code du catalogue désigne le bon jeu (vérifié sur les fiches Philibert)
    expect(findByEan(catalog as CatalogGame[], '3558380045731')?.name).toBe('Dice Forge');
    expect(findByEan(catalog as CatalogGame[], '3664824002601')?.name).toBe('Kingdomino');
  });
});

describe('Ajout par code-barres', () => {
  it('rapproche un nom de boutique du catalogue', () => {
    expect(matchCatalogByName(catalog as CatalogGame[], 'SPLENDOR')?.id).toBe('splendor');
    expect(matchCatalogByName(catalog as CatalogGame[], 'Room 25 - Ultimate')).toBeUndefined();
  });
  it('garde les données de la boutique et complète avec l’IA', () => {
    const g = mergeFound(
      { name: 'Room 25 - Ultimate', ean: '3760146647572', minPlayers: 1, maxPlayers: 8, publisher: 'Matagot' },
      { name: 'Room 25', minPlayers: '2', maxPlayers: 6, complexity: 2.04, categories: ['Déduction', 3], description: 'Évadez-vous.', year: 'inconnu' },
    );
    expect(g).toMatchObject({ name: 'Room 25 - Ultimate', minPlayers: 1, maxPlayers: 8, publisher: 'Matagot', complexity: 2, categories: ['Déduction'], description: 'Évadez-vous.' });
    expect(g.year).toBeUndefined();
  });
});

describe('corrections', () => {
  it('« Envie de… » filtre vraiment le tirage, sauf en mode chaos', () => {
    const pool = candidates(games, { families: ['cooperatif'] }, 'equitable');
    expect(pool.length).toBeGreaterThan(0);
    expect(pool.length).toBeLessThan(games.length);
    for (const g of pool) expect(classify(g).families).toContain('cooperatif');
    expect(candidates(games, { families: ['cooperatif'] }, 'chaos')).toHaveLength(games.length);
  });
  it('ne propose ni un jeu prêté ni un jeu précommandé', () => {
    const loan = { id: 'l', gameId: games[0].id, borrower: 'Max', since: '2026-01-01' };
    expect(atHome(games, [loan])).toHaveLength(games.length - 1);
    expect(atHome(games, [{ ...loan, returnedAt: '2026-01-02' }])).toHaveLength(games.length);
    expect(suggest([{ ...games[0], status: 'preordered' }], {})).toHaveLength(0);
  });
  it('compte six mois distincts même un 31', () => {
    const keys = lastMonths(6, new Date(2026, 2, 31)).map((d) => localDay(d).slice(0, 7));
    expect(keys).toEqual(['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03']);
  });
  it('lit un CSV Excel en encodage Windows et garde le statut précommandé', () => {
    const latin = Uint8Array.from([...'Nom;Durée;Statut\nÉvolution;60;preordered'].map((c) => c.charCodeAt(0)));
    const { games: g } = importCsv(decodeCsv(latin));
    expect(g[0]).toMatchObject({ name: 'Évolution', minDuration: 60, status: 'preordered' });
  });
  it('écrit les durées lisiblement', () => {
    expect([45, 60, 90, 125].map(minutesLabel)).toEqual(['45 min', '1 h', '1 h 30', '2 h 05']);
  });
});
