// Évalue la lecture des boîtes par l'IA de la version web, sur des photos libres de Wikipédia, puis la recherche dans le catalogue.
// Lancé par .github/workflows/lumo-eval.yml. Les photos ne sont ni gardées ni publiées.
import { createServer } from 'vite';

const URL_ = `${process.env.LUMO_URL || 'https://ludotheque-lumo.fremaut.workers.dev'}/identify`;
const UA = { 'User-Agent': 'LudothequeEval/1.0' };
const TITLES = (process.env.GAMES || 'Catan|Carcassonne (board game)|Dixit (card game)|Ticket to Ride (board game)|Dominion (card game)|Pandemic (board game)|Agricola (board game)|Puerto Rico (board game)|Power Grid|7 Wonders (board game)|Blokus|Rummikub|Qwirkle|Codenames (board game)|Azul (board game)|Wingspan (board game)|Splendor (game)|Hanabi (card game)|Small World (board game)|Settlers of Catan').split('|');
const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { buildCatalog, matchBox } = await vite.ssrLoadModule('/src/core/index.ts');
const catalog = buildCatalog((await vite.ssrLoadModule('/src/data/catalog.json')).default);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let sure = 0, choice = 0, none = 0;
// Une seule demande pour toutes les adresses de photos : Wikipédia limite les appels.
const api = await fetch(`https://en.wikipedia.org/w/api.php?action=query&redirects=1&titles=${encodeURIComponent(TITLES.join('|'))}&prop=pageimages&piprop=thumbnail&pilimit=50&pithumbsize=960&format=json`, { headers: UA });
if (!api.ok) throw new Error(`Wikipédia répond ${api.status}`);
const pages = Object.values((await api.json()).query?.pages ?? {});
for (const { title, thumbnail } of pages) {
  const src = thumbnail?.source;
  if (!src) { console.log(`— ${title} : pas de photo libre`); continue; }
  await wait(3000);
  const img = await fetch(src, { headers: UA });
  if (!img.ok) { console.log(`— ${title} : photo ${img.status}`); continue; }
  const image = `data:${img.headers.get('content-type')};base64,${Buffer.from(await img.arrayBuffer()).toString('base64')}`;
  const r = await fetch(URL_, { method: 'POST', headers: { Origin: 'https://ludovicfremaut.github.io', 'Content-Type': 'application/json' }, body: JSON.stringify({ image }) });
  const { game = {}, error } = await r.json().catch(() => ({}));
  const read = { text: String(game.text ?? ''), title: String(game.title ?? ''), name: String(game.name ?? ''), expansion: game.isExpansion === true };
  const box = matchBox(catalog, read);
  if (box.sure) sure++; else if (box.candidates.length) choice++; else none++;
  console.log(`${box.sure ? 'SÛR   ' : box.candidates.length ? 'CHOIX ' : 'RIEN  '} ${title} (${src.split('/').pop()}) lu « ${read.title} » / « ${read.name} » → ${box.candidates.slice(0, 4).map((c) => c.name).join(' | ')} ${error ?? ''}`);
}
console.log(`\n${sure} sûrs, ${choice} à choisir, ${none} non trouvés. À relire à la main : la photo montre parfois le matériel, pas la boîte.`);
await vite.close();
