import { useEffect, useState } from 'react';
import { buildCatalog, type Catalog, type CatalogRow } from '../core';

/** Catalogue embarqué dans l'app, lu à la première recherche : il marche sans réseau et n'alourdit pas l'ouverture. */
let loading: Promise<Catalog> | undefined;
let ready: Catalog | undefined;
export const loadCatalog = () =>
  (loading ??= import('../data/catalog.json').then(
    (m) => (ready = buildCatalog(m.default as unknown as CatalogRow[])),
    (e) => {
      loading = undefined; // lecture ratée : la prochaine recherche réessaie
      throw e;
    },
  ));

export function useCatalog(): Catalog | undefined {
  const [catalog, setCatalog] = useState(ready);
  useEffect(() => {
    if (!catalog) loadCatalog().then(setCatalog, () => undefined);
  }, [catalog]);
  return catalog;
}
