export const uid = () =>
  (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '');

export const slugify = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

export const playersLabel = (min: number, max: number) => (min === max ? `${min}` : `${min}–${max}`);
export const durationLabel = (min: number, max: number) => (min === max ? `${min} min` : `${min}–${max} min`);

/** Valide un EAN-13 / UPC-A (clé de contrôle). */
export function isValidEan(code: string) {
  const d = code.replace(/\D/g, '');
  if (d.length !== 13 && d.length !== 12 && d.length !== 8) return false;
  const digits = d.split('').map(Number);
  const check = digits.pop()!;
  const sum = digits
    .reverse()
    .reduce((acc, n, i) => acc + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** Couleur stable par nom, pour les jaquettes générées. */
export function hueOf(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export const initials = (name: string) =>
  name
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 || /\d/.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || name.slice(0, 2).toUpperCase();

/** « 1 jeu », « 3 jeux ». */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

/** 45 → « 45 min », 90 → « 1 h 30 ». */
export const minutesLabel = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`);

const pad = (n: number) => String(n).padStart(2, '0');
/** Date locale AAAA-MM-JJ (toISOString donnerait la veille entre minuit et 1 h ou 2 h). */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Les n derniers mois, du plus ancien au plus récent, sans sauter février un 31. */
export const lastMonths = (n: number, now = new Date()) => Array.from({ length: n }, (_, i) => new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1));
