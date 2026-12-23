import { get, set } from 'idb-keyval';
import { isNative } from './native';

/** Persistance locale. Interface volontairement minimale : on peut la remplacer sans toucher au reste. */
export interface StorageAdapter {
  load<T>(key: string): Promise<T | undefined>;
  save<T>(key: string, value: T): Promise<void>;
  /** Termine tout de suite les écritures en attente (l'app passe en arrière-plan). */
  flush?(): void;
}

export const idbStorage: StorageAdapter = {
  load: (key) => get(key),
  save: (key, value) => set(key, value),
};

/** Fichier de secours : texte lu et écrit dans les documents privés de l'app. */
export interface BackupFile {
  read(): Promise<string | undefined>;
  write(text: string): Promise<void>;
}

/**
 * Stockage de l'app des stores : IndexedDB pour la rapidité, doublé d'un vrai fichier.
 * iOS et Android peuvent vider IndexedDB quand le téléphone manque de place ; le fichier, lui, reste,
 * et il suit la sauvegarde iCloud ou Google quand on change de téléphone.
 */
export function mirroredStorage(main: StorageAdapter, file: (key: string) => BackupFile, delay = 2000): StorageAdapter {
  const pending = new Map<string, unknown>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue = Promise.resolve();
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    for (const [key, value] of pending) {
      const text = JSON.stringify(value);
      queue = queue.then(() => file(key).write(text)).catch((e) => console.warn('Copie de secours impossible', e));
    }
    pending.clear();
  };
  return {
    async load<T>(key: string) {
      const found = await main.load<T>(key).catch(() => undefined);
      if (found !== undefined) return found;
      const text = await file(key).read().catch(() => undefined);
      if (!text) return undefined;
      try {
        return JSON.parse(text) as T;
      } catch {
        return undefined;
      }
    },
    async save(key, value) {
      pending.set(key, value);
      timer ??= setTimeout(flush, delay);
      await main.save(key, value);
    },
    flush,
  };
}

function nativeFile(key: string): BackupFile {
  const path = `${key.replace(/\W+/g, '-')}.json`;
  const fs = () => import('@capacitor/filesystem');
  return {
    async read() {
      const { Filesystem, Directory, Encoding } = await fs();
      // Le fichier temporaire ne sert que si l'app a été coupée entre l'écriture et le renommage.
      for (const p of [path, `${path}.tmp`]) {
        const text = await Filesystem.readFile({ path: p, directory: Directory.Library, encoding: Encoding.UTF8 }).then((r) => String(r.data), () => '');
        try {
          if (text && JSON.parse(text)) return text;
        } catch {
          /* fichier incomplet : on essaie l'autre */
        }
      }
      return undefined;
    },
    async write(text) {
      const { Filesystem, Directory, Encoding } = await fs();
      const directory = Directory.Library;
      await Filesystem.writeFile({ path: `${path}.tmp`, data: text, directory, encoding: Encoding.UTF8 });
      await Filesystem.deleteFile({ path, directory }).catch(() => undefined);
      await Filesystem.rename({ from: `${path}.tmp`, to: path, directory, toDirectory: directory });
    },
  };
}

export const appStorage: StorageAdapter = isNative ? mirroredStorage(idbStorage, nativeFile) : idbStorage;
