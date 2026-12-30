// Cœur métier, indépendant du framework : réutilisable tel quel dans une app
// Capacitor, React Native/Expo ou un worker.

export type GameStatus = 'owned' | 'wishlist' | 'preordered' | 'sold';

export interface Game {
  id: string;
  name: string;
  year?: number;
  ean?: string;
  bggId?: number;
  image?: string;
  publisher?: string;
  designers?: string[];
  minPlayers: number;
  maxPlayers: number;
  bestPlayers?: number;
  minDuration: number;
  maxDuration: number;
  age?: number;
  /** De 1 (léger) à 5 (expert) */
  complexity?: number;
  /** Note moyenne d'un fichier importé par la personne : gardée pour l'export, jamais affichée. */
  rating?: number;
  /** Note perso sur 10 */
  myRating?: number;
  categories: string[];
  mechanics: string[];
  description?: string;
  status: GameStatus;
  favorite?: boolean;
  location?: string;
  notes?: string;
  addedAt: string;
}

export interface Play {
  id: string;
  gameId: string;
  date: string;
  players: string[];
  winner?: string;
  duration?: number;
  note?: string;
}

export interface Loan {
  id: string;
  gameId: string;
  borrower: string;
  since: string;
  returnedAt?: string;
}

/** Ligne de src/data/catalog.json, tirée de Wikidata. Les clés sont courtes parce que l'app embarque des milliers de lignes. */
export interface CatalogRow {
  /** Identifiant Wikidata */
  q: string;
  /** Nom français, sinon international */
  n: string;
  /** Autres noms : anglais, titres alternatifs */
  o?: string[];
  y?: number;
  /** Joueurs, minimum et maximum */
  p?: [number, number];
  /** Durée en minutes, minimum et maximum */
  d?: [number, number];
  a?: number;
  c?: string[];
  /** Codes-barres */
  e?: string[];
  /** Éditeur, s'il n'y en a qu'un */
  b?: string;
}

/** Jeu du catalogue. Une valeur absente est inconnue : on la fait compléter, on ne l'invente pas. */
export interface CatalogGame {
  id: string;
  name: string;
  aliases: string[];
  eans: string[];
  year?: number;
  minPlayers?: number;
  maxPlayers?: number;
  minDuration?: number;
  maxDuration?: number;
  age?: number;
  publisher?: string;
  categories: string[];
}

export interface Criteria {
  players?: number;
  /** Temps disponible en minutes */
  time?: number;
  /** Âge du plus jeune joueur */
  youngest?: number;
  /** 'light' | 'medium' | 'heavy' */
  weight?: WeightClass;
  families?: Family[];
  includeWishlist?: boolean;
}

export type DurationClass = 'express' | 'court' | 'moyen' | 'long';
export type WeightClass = 'light' | 'medium' | 'heavy';
export type Family =
  | 'cooperatif'
  | 'ambiance'
  | 'strategie'
  | 'familial'
  | 'enfants'
  | 'duel'
  | 'solo'
  | 'enquete'
  | 'cartes'
  | 'puzzle'
  | 'conflit';

export interface Classification {
  duration: DurationClass;
  weight: WeightClass;
  families: Family[];
  profile: 'solo' | 'duo' | 'petit-groupe' | 'grand-groupe';
}
