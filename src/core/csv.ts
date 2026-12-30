import type { Game, GameStatus } from './types';
import { uid, slugify } from './util';

/** Texte d'un fichier CSV : UTF-8, sinon l'encodage Windows des exports Excel français. */
export function decodeCsv(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Parse un CSV (séparateur , ; ou tabulation détecté), gère les guillemets et retours ligne. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const counts = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length] as const);
  const delim = counts.sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

// Synonymes d'en-têtes : exports Myludo, BoardGameGeek et saisies libres.
const FIELDS: Record<string, string[]> = {
  name: ['nom', 'name', 'titre', 'title', 'jeu', 'objectname', 'game'],
  year: ['annee', 'year', 'yearpublished', 'anneedesortie', 'sortie'],
  ean: ['ean', 'ean13', 'codebarre', 'codebarres', 'barcode', 'upc', 'gtin'],
  bggId: ['bggid', 'objectid', 'idbgg', 'bgg'],
  minPlayers: ['joueursmin', 'minplayers', 'nbjoueursmin', 'nombredejoueursmin', 'min'],
  maxPlayers: ['joueursmax', 'maxplayers', 'nbjoueursmax', 'nombredejoueursmax', 'max'],
  players: ['joueurs', 'players', 'nbjoueurs', 'nombredejoueurs'],
  minDuration: ['dureemin', 'minplaytime', 'tempsmin'],
  maxDuration: ['dureemax', 'maxplaytime', 'tempsmax'],
  duration: ['duree', 'playingtime', 'temps', 'dureedepartie', 'time'],
  age: ['age', 'agemin', 'agemini', 'minage', 'bggrecagerange'],
  complexity: ['complexite', 'avgweight', 'weight', 'poids', 'difficulte'],
  rating: ['note', 'average', 'rating', 'notemoyenne', 'baverage'],
  myRating: ['manote', 'rating_perso', 'myrating', 'notepersonnelle', 'rating'],
  categories: ['categories', 'categorie', 'genre', 'genres', 'themes', 'theme', 'type'],
  mechanics: ['mecaniques', 'mecanique', 'mechanics', 'mechanic'],
  publisher: ['editeur', 'publisher', 'edition'],
  designers: ['auteur', 'auteurs', 'designer', 'designers'],
  image: ['image', 'imageurl', 'cover', 'couverture', 'thumbnail'],
  description: ['description', 'resume', 'synopsis'],
  location: ['emplacement', 'location', 'etagere', 'lieu'],
  notes: ['commentaire', 'comment', 'notes', 'remarque'],
  own: ['own', 'possede', 'collection', 'statut', 'status'],
  wishlist: ['wishlist', 'souhait', 'envie', 'listedenvies'],
};

export function mapHeaders(headers: string[]) {
  const map: Record<string, number> = {};
  const normed = headers.map(norm);
  for (const [field, syns] of Object.entries(FIELDS)) {
    const idx = normed.findIndex((h) => syns.includes(h));
    if (idx >= 0 && !Object.values(map).includes(idx)) map[field] = idx;
  }
  // « rating » BGG = note perso si une colonne « average » existe
  if (normed.includes('average') && normed.includes('rating')) {
    map.rating = normed.indexOf('average');
    map.myRating = normed.indexOf('rating');
  }
  return map;
}

const num = (v?: string) => {
  if (!v) return undefined;
  const n = parseFloat(v.replace(',', '.').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const range = (v?: string): [number?, number?] => {
  if (!v) return [];
  const parts = v.match(/\d+(?:[.,]\d+)?/g)?.map((x) => parseFloat(x.replace(',', '.'))) ?? [];
  return [parts[0], parts[1] ?? parts[0]];
};
const list = (v?: string) =>
  (v ?? '')
    .split(/[|,;/]/)
    .map((s) => s.trim())
    .filter(Boolean);

export interface CsvImportResult {
  games: Game[];
  skipped: number;
  mapped: string[];
  /** Jeux dont le fichier ne donne pas les joueurs ou la durée : des valeurs par défaut les remplacent. */
  unknown: { players: Set<string>; duration: Set<string> };
}

export function importCsv(text: string, now = new Date().toISOString()): CsvImportResult {
  const rows = parseCsv(text);
  if (rows.length < 2) return { games: [], skipped: 0, mapped: [], unknown: { players: new Set(), duration: new Set() } };
  const map = mapHeaders(rows[0]);
  const get = (r: string[], f: string) => (map[f] !== undefined ? r[map[f]]?.trim() : undefined);
  const games: Game[] = [];
  let skipped = 0;
  const unknown = { players: new Set<string>(), duration: new Set<string>() };
  for (const r of rows.slice(1)) {
    const name = get(r, 'name');
    if (!name) {
      skipped++;
      continue;
    }
    const [pMin, pMax] = range(get(r, 'players'));
    const [dMin, dMax] = range(get(r, 'duration'));
    const minPlayers = num(get(r, 'minPlayers')) ?? pMin ?? 1;
    const maxPlayers = num(get(r, 'maxPlayers')) ?? pMax ?? Math.max(minPlayers, 4);
    const minDuration = num(get(r, 'minDuration')) ?? dMin ?? 30;
    const maxDuration = num(get(r, 'maxDuration')) ?? dMax ?? minDuration;
    const ownRaw = norm(get(r, 'own') ?? '1');
    const wish = norm(get(r, 'wishlist') ?? '0');
    let status: GameStatus = 'owned';
    if (wish === '1' || wish === 'oui' || wish === 'true') status = 'wishlist';
    if (ownRaw === '0' && status !== 'wishlist') status = 'wishlist';
    if (/souhait|wish|envie/.test(ownRaw)) status = 'wishlist';
    if (/preorder|precommand/.test(ownRaw)) status = 'preordered';
    if (/vendu|sold/.test(ownRaw)) status = 'sold';
    let complexity = num(get(r, 'complexity'));
    if (complexity && complexity > 5) complexity = complexity / 2;
    let rating = num(get(r, 'rating'));
    if (rating && rating > 10) rating = rating / 10;
    let myRating = map.myRating !== map.rating ? num(get(r, 'myRating')) : undefined;
    if (myRating && myRating > 10) myRating = myRating / 10;
    const ean = get(r, 'ean')?.replace(/\D/g, '') || undefined;
    const id = `${slugify(name)}-${uid().slice(0, 4)}`;
    if (!(num(get(r, 'minPlayers')) ?? pMin ?? num(get(r, 'maxPlayers')))) unknown.players.add(id);
    if (!(num(get(r, 'minDuration')) ?? dMin ?? num(get(r, 'maxDuration')))) unknown.duration.add(id);
    games.push({
      id,
      name,
      year: num(get(r, 'year')),
      ean,
      bggId: num(get(r, 'bggId')),
      minPlayers,
      maxPlayers: Math.max(minPlayers, maxPlayers),
      minDuration,
      maxDuration: Math.max(minDuration, maxDuration),
      age: num(get(r, 'age')),
      complexity,
      rating,
      myRating,
      categories: list(get(r, 'categories')),
      mechanics: list(get(r, 'mechanics')),
      publisher: get(r, 'publisher') || undefined,
      designers: list(get(r, 'designers')),
      image: get(r, 'image') || undefined,
      description: get(r, 'description') || undefined,
      location: get(r, 'location') || undefined,
      notes: get(r, 'notes') || undefined,
      status,
      addedAt: now,
    });
  }
  return { games, skipped, mapped: Object.keys(map), unknown };
}

const esc = (v: unknown) => {
  const s = Array.isArray(v) ? v.join(' | ') : v === undefined || v === null ? '' : String(v);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportCsv(games: Game[]) {
  const cols: [string, keyof Game][] = [
    ['Nom', 'name'],
    ['Année', 'year'],
    ['EAN', 'ean'],
    ['BGG ID', 'bggId'],
    ['Joueurs min', 'minPlayers'],
    ['Joueurs max', 'maxPlayers'],
    ['Durée min', 'minDuration'],
    ['Durée max', 'maxDuration'],
    ['Âge', 'age'],
    ['Complexité', 'complexity'],
    ['Note', 'rating'],
    ['Ma note', 'myRating'],
    ['Catégories', 'categories'],
    ['Mécaniques', 'mechanics'],
    ['Éditeur', 'publisher'],
    ['Statut', 'status'],
    ['Emplacement', 'location'],
    ['Commentaire', 'notes'],
  ];
  const lines = [cols.map((c) => c[0]).join(';')];
  for (const g of games) lines.push(cols.map(([, k]) => esc(g[k])).join(';'));
  return '﻿' + lines.join('\n');
}
