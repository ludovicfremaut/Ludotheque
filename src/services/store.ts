import { useSyncExternalStore } from 'react';
import catalogJson from '../data/catalog.json';
import { fromCatalog, uid } from '../core';
import type { CatalogGame, Game, Loan, Play } from '../core';
import { appStorage, type StorageAdapter } from './storage';

export interface Settings {
  playerName: string;
  friends: string[];
  /** Version web : accord pour envoyer des données à Lumo IA (absent : pas encore demandé). */
  aiConsent?: boolean;
  onboarded: boolean;
}

export interface State {
  games: Game[];
  plays: Play[];
  loans: Loan[];
  settings: Settings;
  ready: boolean;
}

const KEY = 'ludotheque:v2';
const defaultSettings: Settings = { playerName: '', friends: [], onboarded: false };

export const catalog = catalogJson as CatalogGame[];

class Store {
  private state: State = { games: [], plays: [], loans: [], settings: defaultSettings, ready: false };
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private storage: StorageAdapter) {}

  async init() {
    try {
      const saved = await this.storage.load<Omit<State, 'ready'>>(KEY);
      if (saved) this.state = { ...this.state, ...saved, settings: { ...defaultSettings, ...saved.settings } };
    } catch (e) {
      console.warn('Lecture locale impossible', e);
    }
    this.set({ ready: true }, false);
    // Écrit tout de suite quand l'app passe en arrière-plan (iPhone peut la fermer sans prévenir).
    addEventListener('pagehide', this.flush);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && (this.flush(), this.storage.flush?.()));
    // Demande au navigateur de ne pas purger la ludothèque.
    if (this.state.games.length) void navigator.storage?.persist?.().catch(() => undefined);
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  get = () => this.state;

  private set(patch: Partial<State>, persist = true) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
    if (persist) {
      clearTimeout(this.timer);
      this.timer = setTimeout(this.flush, 150);
    }
  }

  private flush = () => {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    const { ready: _r, ...data } = this.state;
    this.storage.save(KEY, data).catch((e) => console.warn('Sauvegarde locale impossible', e));
  };

  // Jeux
  addGames(games: Game[]) {
    this.set({ games: [...games, ...this.state.games] });
  }
  upsertGame(game: Game) {
    const exists = this.state.games.some((g) => g.id === game.id);
    this.set({ games: exists ? this.state.games.map((g) => (g.id === game.id ? game : g)) : [game, ...this.state.games] });
  }
  patchGame(id: string, patch: Partial<Game>) {
    this.set({ games: this.state.games.map((g) => (g.id === id ? { ...g, ...patch } : g)) });
  }
  removeGame(id: string) {
    this.set({
      games: this.state.games.filter((g) => g.id !== id),
      plays: this.state.plays.filter((p) => p.gameId !== id),
      loans: this.state.loans.filter((l) => l.gameId !== id),
    });
  }

  // Parties
  addPlay(play: Omit<Play, 'id'>) {
    const friends = new Set(this.state.settings.friends);
    play.players.forEach((p) => p && friends.add(p));
    this.set({ plays: [{ ...play, id: uid() }, ...this.state.plays], settings: { ...this.state.settings, friends: [...friends] } });
  }
  removePlay(id: string) {
    this.set({ plays: this.state.plays.filter((p) => p.id !== id) });
  }

  // Prêts
  lend(gameId: string, borrower: string) {
    this.set({ loans: [{ id: uid(), gameId, borrower, since: new Date().toISOString() }, ...this.state.loans] });
  }
  giveBack(loanId: string) {
    this.set({ loans: this.state.loans.map((l) => (l.id === loanId ? { ...l, returnedAt: new Date().toISOString() } : l)) });
  }

  updateSettings(patch: Partial<Settings>) {
    this.set({ settings: { ...this.state.settings, ...patch } });
  }

  replaceAll(data: Partial<Omit<State, 'ready'>>) {
    this.set({ games: data.games ?? [], plays: data.plays ?? [], loans: data.loans ?? [], settings: { ...defaultSettings, ...data.settings, onboarded: true } });
  }

  loadDemo() {
    const pick = ['azul', 'splendor', 'wingspan', 'pandemic', 'the-crew', 'just-one', 'dixit', 'skyjo', '7-wonders-duel', 'cascadia', 'dune-imperium', 'king-of-tokyo', 'sky-team', 'heat-pedal-to-the-metal', 'codenames', 'carcassonne', 'jaipur', 'brass-birmingham', 'time-s-up', 'akropolis'];
    const games = catalog.filter((c) => pick.includes(c.id)).map((c, i) => ({ ...fromCatalog(c), favorite: i % 6 === 0 }));
    const wish = catalog.filter((c) => ['ark-nova', 'harmonies', 'seti'].includes(c.id)).map((c) => fromCatalog(c, 'wishlist'));
    const people = ['Ludo', 'Camille', 'Max', 'Léa', 'Tom'];
    const plays: Play[] = [];
    const now = Date.now();
    for (let i = 0; i < 26; i++) {
      const g = games[(i * 7) % games.length];
      const n = Math.max(g.minPlayers, Math.min(g.maxPlayers, 2 + (i % 3)));
      const ps = people.slice(0, n);
      plays.push({ id: uid(), gameId: g.id, date: new Date(now - (i * 5 + (i % 4)) * 86_400_000).toISOString(), players: ps, winner: ps[i % ps.length] });
    }
    const loans: Loan[] = [{ id: uid(), gameId: games[3].id, borrower: 'Camille', since: new Date(now - 12 * 86_400_000).toISOString() }];
    this.set({ games: [...games, ...wish], plays, loans, settings: { ...this.state.settings, friends: people, playerName: this.state.settings.playerName || 'Ludo', onboarded: true } });
  }
}

export const store = new Store(appStorage);

export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.get()));
}
