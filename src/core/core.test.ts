import { describe, expect, it } from 'vitest';
import rows from '../data/catalog.json';
import { atHome, candidates, classify, decodeCsv, draw, lastMonths, localDay, minutesLabel, exportCsv, importCsv, isValidEan, parseCsv, parseQuery, seeded, suggest, findByEan, matchCatalogByName, mergeFound, buildCatalog, buyLinks, ideas, matchBox, ownImage, searchCatalog, sheetOf, unknownFacts, vignetteOf } from './index';
import { DEMO, DEMO_WISHES } from '../services/demo';
import type { CatalogRow, Game } from './types';

const catalog = buildCatalog(rows as unknown as CatalogRow[]);
const game = (name: string, extra: Partial<Game> = {}) => ({ mechanics: [], status: 'owned', addedAt: '2026-01-01', ...sheetOf(matchCatalogByName(catalog, name)!), ...extra }) as Game;
const games: Game[] = catalog.games.filter((c) => c.minPlayers && c.minDuration).slice(0, 65).map((c) => ({ mechanics: [], status: 'owned', addedAt: '2026-01-01', ...sheetOf(c) }) as unknown as Game);

describe('classification', () => {
  it('reconnaît un coopératif et un duel', () => {
    expect(classify(game('Pandémie')).families).toContain('cooperatif');
    expect(classify(game('7 Wonders Duel')).families).toContain('duel');
    expect(classify(game('Terraforming Mars', { complexity: 3.3 })).weight).toBe('heavy');
    expect(classify(game('Dobble', { minDuration: 10, maxDuration: 15 })).duration).toBe('express');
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
    expect(draw(games, { players: 400 }, 'equitable')).toBeNull();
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

describe('questions posées au compagnon', () => {
  it('comprend une demande en français', () => {
    const p = parseQuery('Un jeu coop pour 4 joueurs en 30 minutes ?');
    expect(p.criteria).toMatchObject({ players: 4, time: 30 });
    expect(p.criteria.families).toContain('cooperatif');
    expect(parseQuery('on est deux, surprends-moi').intent).toBe('random');
    expect(parseQuery('quelles nouveautés acheter chez Philibert').intent).toBe('news');
  });
});

describe('catalogue libre', () => {
  it('retrouve par leur nom des jeux connus en France', () => {
    for (const n of ['Catane', 'Dixit', 'Azul', 'Dobble', '7 Wonders', 'Les Aventuriers du Rail', 'Skyjo', 'Carcassonne', 'Splendor', 'Kingdomino', 'Uno', 'Monopoly', 'Codenames', 'Pandémie', 'Trivial Pursuit'])
      expect(searchCatalog(catalog, n)[0]?.name.toLowerCase(), n).toContain(n.toLowerCase().replace(/^les /, ''));
  });
  it('tolère les accents, les espaces et une faute', () => {
    expect(searchCatalog(catalog, 'king domino')[0].name).toBe('Kingdomino');
    expect(searchCatalog(catalog, 'carcasonne')[0].name).toBe('Carcassonne');
    expect(searchCatalog(catalog, 'Pandemic')[0].name).toBe('Pandémie');
    expect(searchCatalog(catalog, '  ')).toEqual([]);
    expect(searchCatalog(catalog, 'zorblax quantique')).toEqual([]);
  });
  it('valide et retrouve un code-barres', () => {
    expect(isValidEan('3558380020974')).toBe(true);
    expect(isValidEan('3558380020975')).toBe(false);
    expect(findByEan(catalog, '3558380020974')?.name).toBe('Splendor');
    expect(findByEan(catalog, '0000000000000')).toBeUndefined();
  });
  it('n’a que des codes-barres valides, et aucune image', () => {
    for (const g of catalog.games) for (const e of g.eans) expect(isValidEan(e), `${g.name} ${e}`).toBe(true);
    expect(JSON.stringify(rows)).not.toMatch(/https?:|philibert|boardgamegeek/i);
  });
  it('contient les jeux de la démonstration, avec joueurs, durée et âge', () => {
    for (const n of [...DEMO, ...DEMO_WISHES]) {
      const g = matchCatalogByName(catalog, n);
      expect(g && unknownFacts(g), n).toEqual([]);
    }
  });
  it('dit ce qu’il ne sait pas au lieu de l’inventer', () => {
    const g = matchCatalogByName(catalog, 'Skyjo')!;
    expect(unknownFacts(g)).toContain('la durée');
    expect(sheetOf(g)).not.toHaveProperty('minDuration');
  });
});

describe('photo d’une boîte', () => {
  const read = (title: string, text = title) => matchBox(catalog, { text, title, name: '' });
  it('reconnaît le jeu dont tout le nom est sur la boîte', () => {
    const r = read('SPLENDOR', 'SPLENDOR Marc André Space Cowboys 2-4 30 min 10+');
    expect([r.candidates[0].name, r.sure]).toEqual(['Splendor', true]);
  });
  it('ne prend pas une édition ou une extension pour le jeu de base', () => {
    const r = read('7 Wonders Duel');
    expect([r.candidates[0].name, r.sure]).toEqual(['7 Wonders Duel', true]);
    expect(read('Splendor extension Inconnue').sure).toBe(false);
    // Mention écrite en petit, hors du titre lu.
    for (const [title, small] of [['WINGSPAN', 'Extension Europe'], ['7 WONDERS', 'Duel'], ['7 WONDERS', 'Leaders'], ['DIXIT', 'Odyssey'], ['CARCASSONNE', 'Extension 1']])
      expect(read(title, `${title} ${small}`).sure, small).toBe(false);
    expect(matchBox(catalog, { title: 'Wingspan', name: 'Wingspan', text: 'Wingspan', expansion: true }).sure).toBe(false);
  });
  it('ne croit pas un nom deviné sans titre lu', () => {
    expect(matchBox(catalog, { text: '', title: '', name: 'Scythe' }).sure).toBe(false);
  });
  it('fait choisir entre deux jeux du même nom', () => {
    const r = read('Dune');
    expect(r.sure).toBe(false);
    expect(r.candidates.filter((g) => g.name === 'Dune').length).toBeGreaterThan(1);
    expect(matchCatalogByName(catalog, 'Dune')).toBeUndefined();
  });
  it('ne propose rien d’assuré pour une boîte inconnue', () => {
    expect(read('Zorblax quantique').sure).toBe(false);
  });
});

describe('images et achats', () => {
  it('n’affiche que les photos de la personne', () => {
    expect(ownImage('data:image/jpeg;base64,AA')).toBeTruthy();
    expect(ownImage('https://cdn.example/jaquette.jpg')).toBeUndefined();
  });
  it('dessine une vignette selon le type de jeu', () => {
    expect(vignetteOf({ categories: ['Coopératif'] })).toBe('cooperatif');
    expect(vignetteOf({ categories: ['Jeu de dés'] })).toBe('des');
    expect(vignetteOf({ categories: [], maxPlayers: 2 })).toBe('duel');
    expect(vignetteOf({})).toBe('familial');
  });
  it('propose des jeux récents que l’on n’a pas', () => {
    const list = ideas(catalog, games, 10, 2026);
    expect(list.length).toBeGreaterThan(3);
    for (const g of list) expect(games.some((x) => x.name === g.name)).toBe(false);
  });
  it('ne garde de l’IA que des champs bien formés', () => {
    expect(mergeFound({ name: 'X' }, { categories: 'Famille, Cartes', minPlayers: '2', isExpansion: true })).toEqual({ name: 'X', minPlayers: 2 });
  });
  it('écrit de simples liens de recherche', () => {
    expect(buyLinks('Dé & Cie').every((l) => l.url.startsWith('https://') && l.url.endsWith('D%C3%A9%20%26%20Cie'))).toBe(true);
  });
});

describe('Ajout par code-barres', () => {
  it('rapproche un nom du catalogue sans confondre les éditions', () => {
    expect(matchCatalogByName(catalog, 'SPLENDOR')?.name).toBe('Splendor');
    expect(matchCatalogByName(catalog, 'Room 25 - Ultimate')).toBeUndefined();
  });
  it('garde les données de la base publique et complète avec l’IA', () => {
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
