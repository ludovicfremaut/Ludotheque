/**
 * Codes-barres absents du catalogue : base ouverte Open Products Facts, licence ODbL, citée dans les Réglages.
 * Règle de la base : un appel pour un vrai scan. L'app l'interroge donc directement, sans rien recopier ni garder.
 */
export interface PublicProduct {
  name: string;
  publisher?: string;
}

/** `null` : code absent de la base. Lève une erreur si la base ne répond pas. */
export async function lookupPublicBase(ean: string): Promise<PublicProduct | null> {
  const res = await fetch(`https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(ean)}.json?fields=product_name,product_name_fr,brands`, { signal: AbortSignal.timeout(10000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Open Products Facts ne répond pas');
  const { product } = (await res.json()) as { product?: { product_name?: string; product_name_fr?: string; brands?: string } };
  const name = (product?.product_name_fr || product?.product_name || '').trim().slice(0, 120);
  return name ? { name, publisher: product?.brands?.split(',')[0].trim() || undefined } : null;
}
