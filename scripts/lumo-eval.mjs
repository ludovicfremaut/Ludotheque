// Évalue la lecture des boîtes par l'IA de la version web, sur des photos libres de Wikipédia, puis la recherche dans le catalogue.
// Lancé par .github/workflows/lumo-eval.yml. Les photos ne sont ni gardées ni publiées.
import { createServer } from 'vite';

const URL_ = `${process.env.LUMO_URL || 'https://ludotheque-lumo.fremaut.workers.dev'}/identify`;
const UA = { 'User-Agent': 'LudothequeEval/1.0' };
const TITLES = (process.env.GAMES || 'en:Catan|en:Carcassonne (board game)|en:Dixit (card game)|en:Ticket to Ride (board game)|en:Dominion (card game)|en:Pandemic (board game)|en:Agricola (board game)|en:Puerto Rico (board game)|en:Power Grid|en:7 Wonders (board game)|en:Blokus|en:Rummikub|en:Qwirkle|en:Codenames (board game)|en:Azul (board game)|en:Wingspan (board game)|en:Splendor (game)|en:Hanabi (card game)|en:Small World (board game)|en:Settlers of Catan').split('|');
const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { buildCatalog, matchBox } = await vite.ssrLoadModule('/src/core/index.ts');
const catalog = buildCatalog((await vite.ssrLoadModule('/src/data/catalog.json')).default);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let sure = 0, choice = 0, none = 0;
for (const t of TITLES) {
  const [lang, title] = t.split(':');
  const api = await fetch(`https://${lang}.wikipedia.org/w/api.php?action=query&redirects=1&titles=${encodeURIComponent(title)}&prop=pageimages&piprop=thumbnail&pilicense=free&pithumbsize=960&format=json`, { headers: UA }).then((r) => r.json()).catch(() => ({}));
  const src = Object.values(api.query?.pages ?? {})[0]?.thumbnail?.source;
  if (!src) { console.log(`— ${title} : pas de photo libre`); continue; }
  const img = await fetch(src, { headers: UA });
  if (!img.ok) { console.log(`— ${title} : photo ${img.status}`); continue; }
  const image = `data:${img.headers.get('content-type')};base64,${Buffer.from(await img.arrayBuffer()).toString('base64')}`;
  const r = await fetch(URL_, { method: 'POST', headers: { Origin: 'https://ludovicfremaut.github.io', 'Content-Type': 'application/json' }, body: JSON.stringify({ image }) });
  const { game = {}, error } = await r.json().catch(() => ({}));
  const read = { text: String(game.text ?? ''), title: String(game.title ?? ''), name: String(game.name ?? '') };
  const box = matchBox(catalog, read);
  if (box.sure) sure++; else if (box.candidates.length) choice++; else none++;
  console.log(`${box.sure ? 'SÛR   ' : box.candidates.length ? 'CHOIX ' : 'RIEN  '} ${title} (${src.split('/').pop()}) lu « ${read.title} » / « ${read.name} » → ${box.candidates.slice(0, 4).map((c) => c.name).join(' | ')} ${error ?? ''}`);
  await wait(1500);
}
console.log(`\n${sure} sûrs, ${choice} à choisir, ${none} non trouvés. À relire à la main : la photo montre parfois le matériel, pas la boîte.`);
await vite.close();
