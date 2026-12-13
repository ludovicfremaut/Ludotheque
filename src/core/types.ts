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
  /** Poids 1 (léger) → 5 (expert), échelle BGG */
  complexity?: number;
  /** Note communauté sur 10 */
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

export type CatalogGame = Omit<Game, 'status' | 'addedAt'>;

export interface Release {
  name: string;
  minPlayers: number;
  maxPlayers: number;
  duration: number;
  age: number;
  kind: string;
  pitch: string;
  tags: string[];
  year: number;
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
