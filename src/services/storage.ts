import { get, set } from 'idb-keyval';

/**
 * Persistance locale (IndexedDB). Interface volontairement minimale : pour l'app
 * mobile, on peut la remplacer par @capacitor/preferences ou SQLite sans toucher au reste.
 */
export interface StorageAdapter {
  load<T>(key: string): Promise<T | undefined>;
  save<T>(key: string, value: T): Promise<void>;
}

export const idbStorage: StorageAdapter = {
  load: (key) => get(key),
  save: (key, value) => set(key, value),
};
