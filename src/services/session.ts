import { useCallback, useSyncExternalStore } from 'react';

/**
 * État d'écran gardé en mémoire tant que l'app est ouverte (filtres, page courante, conversation) :
 * on retrouve l'écran tel qu'on l'a laissé en revenant d'une fiche.
 */
const values = new Map<string, unknown>();
const listeners = new Set<() => void>();

export function useSession<T>(key: string, initial: T) {
  const value = useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => (values.has(key) ? (values.get(key) as T) : initial),
  );
  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      const prev = values.has(key) ? (values.get(key) as T) : initial;
      values.set(key, typeof next === 'function' ? (next as (p: T) => T)(prev) : next);
      listeners.forEach((l) => l());
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return [value, setValue] as const;
}
