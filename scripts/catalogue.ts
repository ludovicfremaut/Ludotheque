/**
 * Refait src/data/catalog.json depuis Wikidata, dont les données sont sous licence CC0 (domaine public).
 * Usage : node scripts/catalogue.ts (Node 22.18 ou plus). Derrière un proxy : NODE_USE_ENV_PROXY=1.
 * Aucune autre source : une valeur absente de Wikidata reste absente, l'app la fait compléter. Voir decisions/0002.
 */
import { writeFileSync } from 'node:fs';
import { CATEGORIES } from '../src/core/categories.ts';
import type { CatalogRow } from '../src/core/types.ts';

type Cell = { value: string; 'xml:lang'?: string };
type Row = Record<string, Cell | undefined>;
const id = (c?: Cell) => c?.value.split('/').pop() ?? '';

async function sparql(query: string, tries = 5): Promise<Row[]> {
  for (let i = 1; ; i++) {
    const res = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'LudothequeCatalogue/1.0' },
      body: `query=${encodeURIComponent(query)}`,
    }).catch(() => null);
    if (res?.ok) return ((await res.json()) as { results: { bindings: Row[] } }).results.bindings;
    if (i >= tries) throw new Error(`Wikidata ne répond pas (${res?.status ?? 'réseau'})`);
    await new Promise((r) => setTimeout(r, 3000 * i));
  }
}

/** Natures qui ne sont pas des boîtes de jeu : jeux vidéo, logiciels, variantes d'échecs, blocs de cartes Magic… */
const NOT_A_GAME = new Set('Q22815098 Q299191 Q985834 Q7889 Q4830453 Q341 Q133935013 Q47728 Q31629 Q71679871 Q19272838 Q848991 Q12669521 Q5434359 Q11298749 Q1275314 Q133889197 Q2526804 Q2796140 Q138749587 Q58785888 Q643053 Q7840125 Q108570309 Q690264 Q933844 Q48997688 Q4438147 Q2312410 Q2755547 Q21198342 Q1004 Q559618 Q31977010 Q28807042'.split(' '));

const sets = await Promise.all([
  sparql('SELECT ?g WHERE { ?g wdt:P31/wdt:P279* wd:Q131436 }'),
  sparql('SELECT ?g WHERE { ?g wdt:P31/wdt:P279* wd:Q142714 }'),
  sparql('SELECT ?g WHERE { ?g wdt:P2339 [] }'), // reconnu comme jeu de société par les contributeurs de Wikidata
]);
const ids = [...new Set(sets.flat().map((r) => id(r.g)))].sort();
const lots = Array.from({ length: Math.ceil(ids.length / 400) }, (_, i) => ids.slice(i * 400, i * 400 + 400).map((x) => `wd:${x}`).join(' '));

const names: Row[] = [];
const facts: Row[] = [];
let next = 0;
await Promise.all(
  [0, 1, 2].map(async () => {
    while (next < lots.length) {
      const v = lots[next++];
      names.push(
        ...(await sparql(`SELECT ?g ?k ?l WHERE { VALUES ?g { ${v} }
          { ?g rdfs:label ?l BIND("nom" AS ?k) } UNION { ?g skos:altLabel ?l BIND("alias" AS ?k) } UNION { ?g wikibase:sitelinks ?l BIND("liens" AS ?k) }
          FILTER(?k = "liens" || lang(?l) IN ("fr", "en", "mul")) }`)),
      );
      facts.push(
        ...(await sparql(`SELECT ?g ?k ?v ?l WHERE { VALUES ?g { ${v} }
          { ?g wdt:P1872 ?v BIND("min" AS ?k) } UNION { ?g wdt:P1873 ?v BIND("max" AS ?k) } UNION { ?g wdt:P2899 ?v BIND("age" AS ?k) }
          UNION { ?g p:P2047/psn:P2047/wikibase:quantityAmount ?v BIND("secondes" AS ?k) }
          UNION { ?g wdt:P577 ?v BIND("date" AS ?k) } UNION { ?g wdt:P571 ?v BIND("date" AS ?k) } UNION { ?g wdt:P3962 ?v BIND("ean" AS ?k) }
          UNION { ?g wdt:P31 ?v BIND("nature" AS ?k) } UNION { ?g wdt:P136 ?v BIND("genre" AS ?k) } UNION { ?g wdt:P4151 ?v BIND("genre" AS ?k) }
          UNION { ?g wdt:P123 ?v . ?v rdfs:label ?l FILTER(lang(?l) IN ("fr", "en", "mul")) BIND("editeur" AS ?k) } }`)),
      );
    }
  }),
);

interface Entry { label: Record<string, string>; alias: Set<string>; links: number; f: Record<string, string[]>; publishers: Map<string, Record<string, string>> }
const games = new Map<string, Entry>(ids.map((x) => [x, { label: {}, alias: new Set(), links: 0, f: {}, publishers: new Map() }]));
for (const r of names) {
  const g = games.get(id(r.g))!;
  if (r.k!.value === 'liens') g.links = Number(r.l!.value);
  else if (r.k!.value === 'nom') g.label[r.l!['xml:lang']!] = r.l!.value;
  else g.alias.add(r.l!.value);
}
for (const r of facts) {
  const g = games.get(id(r.g))!;
  if (r.k!.value === 'editeur') {
    const p = g.publishers.get(id(r.v)) ?? {};
    p[r.l!['xml:lang']!] = r.l!.value;
    g.publishers.set(id(r.v), p);
  } else (g.f[r.k!.value] ??= []).push(r.k!.value === 'nature' || r.k!.value === 'genre' ? id(r.v) : r.v!.value);
}

const best = (l: Record<string, string>) => l.fr ?? l.mul ?? l.en;
const ints = (v: string[] = [], min: number, max: number) => v.map(Number).filter((n) => Number.isInteger(n) && n >= min && n <= max);
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Clé de contrôle d'un EAN-13, EAN-8 ou UPC-A : une faute de saisie dans Wikidata ne passe pas. */
const goodEan = (e: string) => {
  const d = e.replace(/\D/g, '').replace(/^0+(?=\d{12,13}$)/, '');
  if (![8, 12, 13].includes(d.length)) return '';
  const sum = [...d.slice(0, -1)].reverse().reduce((a, c, i) => a + Number(c) * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(d.at(-1)) ? d : '';
};

const rows: (CatalogRow & { links: number })[] = [];
for (const [q, g] of games) {
  const name = best(g.label)?.trim();
  if (!name || !/[\p{Script=Latin}\d]/u.test(name) || g.f.nature?.some((n) => NOT_A_GAME.has(n))) continue;
  const mins = ints(g.f.min, 1, 99);
  const maxs = ints(g.f.max, 1, 999);
  const minutes = (g.f.secondes ?? []).map((s) => Math.round(Number(s) / 60)).filter((m) => m >= 1 && m <= 1440);
  const years = (g.f.date ?? []).map((d) => Number(d.slice(0, 4))).filter((y) => y >= 1800 && y <= 2100);
  const eans = [...new Set((g.f.ean ?? []).map(goodEan).filter(Boolean))].sort();
  const ages = ints(g.f.age, 1, 18);
  if (!(g.links || g.label.fr || mins.length || years.length || eans.length)) continue; // simple nom isolé
  const cats = [...new Set([...(g.f.nature ?? []), ...(g.f.genre ?? [])].flatMap((x) => (CATEGORIES[x] ? [CATEGORIES[x]] : [])))].sort();
  const seen = new Set([fold(name)]);
  const alias = [g.label.fr, g.label.mul, g.label.en, ...[...g.alias].sort()].filter((a): a is string => {
    const f = a ? fold(a) : '';
    return f.length > 1 && /[\p{Script=Latin}\d]/u.test(f) && !seen.has(f) && !!seen.add(f);
  });
  const publisher = g.publishers.size === 1 ? (best([...g.publishers.values()][0]) ?? '') : ''; // plusieurs éditeurs : on ne devine pas
  const min = mins.length ? Math.min(...mins) : 0;
  const max = maxs.length ? Math.max(...maxs) : 0;
  const ok = min && max && min <= max;
  rows.push({
    q, n: name[0].toUpperCase() + name.slice(1), links: g.links,
    ...(years.length && { y: Math.min(...years) }),
    ...(ok && { p: [min, max] as [number, number] }),
    ...(minutes.length && { d: [Math.min(...minutes), Math.max(...minutes)] as [number, number] }),
    ...(ages.length && { a: Math.min(...ages) }),
    ...(cats.length && { c: cats }),
    ...(eans.length && { e: eans }),
    ...(alias.length && { o: alias.slice(0, 6) }),
    ...(publisher && { b: publisher }),
  });
}

// Même nom et même année, ou année inconnue : une seule fiche, la plus complète.
const weight = (r: (typeof rows)[number]) => r.links * 10 + (r.p ? 5 : 0) + (r.d ? 5 : 0) + (r.e ? 5 : 0) + (r.y ? 1 : 0);
rows.sort((a, b) => weight(b) - weight(a) || a.n.localeCompare(b.n, 'fr') || a.q.localeCompare(b.q));
const kept: typeof rows = [];
const byName = new Map<string, typeof rows>();
for (const r of rows) {
  const same = byName.get(fold(r.n)) ?? [];
  const twin = same.find((s) => !s.y || !r.y || s.y === r.y);
  if (twin) {
    if (r.e) twin.e = [...new Set([...(twin.e ?? []), ...r.e])].sort();
    continue;
  }
  byName.set(fold(r.n), [...same, r]);
  kept.push(r);
}

// Du plus connu au moins connu : l'ordre du fichier sert à départager deux résultats de recherche.
const out = kept.map(({ links: _l, ...r }) => JSON.stringify(r));
writeFileSync(new URL('../src/data/catalog.json', import.meta.url), `[\n${out.join(',\n')}\n]\n`);
const n = (f: (r: CatalogRow) => unknown) => kept.filter(f).length;
console.log(`${kept.length} jeux, dont ${n((r) => r.p)} avec le nombre de joueurs, ${n((r) => r.d)} avec la durée, ${n((r) => r.a)} avec l'âge, ${n((r) => r.p && r.d)} complets, ${n((r) => r.e)} avec un code-barres (${kept.reduce((s, r) => s + (r.e?.length ?? 0), 0)} codes)`);
