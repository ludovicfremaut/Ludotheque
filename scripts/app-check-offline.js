// Vérifie que l'app marche seule : sans réseau, puis avec un serveur en panne ou au quota épuisé.
// Corps d'une fonction async exécutée dans l'app, après scripts/app-check.js (20 jeux de démo déjà enregistrés).
const until = async (what, test, ms = 30000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) {
    const found = await test();
    if (found) return found;
  }
  throw new Error(`Attendu en vain : ${what}. Écran : ${document.body.innerText.slice(-600)}`);
};
const button = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.textContent) || re.test(b.ariaLabel ?? ''));
const has = (re) => re.test(document.body.innerText);
const type = (el, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const go = (page) => (location.hash = `#/${page}`);
const report = { platform: window.Capacitor.getPlatform(), done: [] };
const ok = (what) => report.done.push(what);
const NEWS = 'https://ludotheque-lumo.fremaut.workers.dev/news';

const realFetch = window.fetch;
let calls = 0;
const fake = (answer) => (window.fetch = async (...a) => (/^https:\/\/(?!localhost)/.test(String(a[0]?.url ?? a[0])) ? (calls++, answer(a[1])) : realFetch(...a)));
const cut = () => Promise.reject(new TypeError('réseau coupé'));

// Android est réellement en mode avion ; ailleurs, on coupe le réseau de la page.
if (report.platform === 'android') {
  if (await realFetch(NEWS).then(() => true, () => false)) throw new Error('Le mode avion n’est pas actif');
} else fake(cut);

await until('la collection au démarrage sans réseau', () => has(/\d+ jeux sur l/));
ok('collection affichée');

const search = async (name) => {
  go('');
  await new Promise((r) => setTimeout(r, 400));
  go('ajouter');
  type(await until('le champ de recherche', () => document.querySelector('input[aria-label="Rechercher un jeu"]')), name);
};
const lumo = async (question, expected) => {
  go('lumo');
  const input = await until('le champ de Lumo', () => location.hash === '#/lumo' && has(/Envoyer/) && button(/Mes stats/) && document.querySelector('form input'));
  const answers = () => input.closest('section').innerText.split(expected).length;
  const before = answers();
  type(input, question);
  await new Promise((r) => setTimeout(r, 200));
  input.form.requestSubmit();
  await until(`la réponse à « ${question} »`, () => answers() > before);
};

// Ajout d'un jeu du catalogue intégré, retrouvé ensuite dans la collection.
await search('Skyjo');
(await until('Skyjo dans le catalogue intégré', () => button(/Skyjo[\s\S]*Ajouter/))).click();
await until('la fiche de Skyjo', async () => {
  if (/#\/jeu\//.test(location.hash) && has(/Skyjo/)) return true;
  document.querySelector('[role="dialog"] .btn.primary')?.click(); // déjà dans la démo : on confirme
});
ok('jeu ajouté depuis le catalogue');

// Tirage au sort.
go('tirage');
(await until('le dé', () => button(/Lancer le tirage/))).click();
await until('le résultat du tirage', () => has(/Le dé a parlé/i));
ok('tirage au sort');

// Lumo répond avec le moteur intégré.
await lumo('un jeu pour 3 en 45 minutes', /je vous propose/);
ok('réponse de Lumo');

for (const [page, text] of [['ce-soir', /./], ['stats', /parties?/i], ['collection', /Skyjo/], ['reglages', /L’IA de Lumo/]]) {
  go(page);
  await until(`l'écran ${page}`, () => has(text));
}
ok('autres écrans');

// La recherche en ligne dit qu'elle est indisponible, sans bloquer la saisie à la main.
const outages = {
  'sans réseau': report.platform === 'android' ? null : cut,
  'quota épuisé (429)': () => new Response('{"error":"Trop de demandes"}', { status: 429 }),
  'serveur en panne (500)': () => new Response('Internal error', { status: 500 }),
  'limite Cloudflare (page 1027)': () => new Response('<!DOCTYPE html><title>Error 1027</title>', { status: 429 }),
  'serveur muet': (o) => new Promise((_, ko) => o?.signal?.addEventListener('abort', () => ko(new DOMException('muet', 'AbortError')))),
};
for (const [name, answer] of Object.entries(outages)) {
  if (answer) fake(answer);
  const before = calls;
  await search(`Zorblax ${name.length}`);
  await until(`le message d'indisponibilité, ${name}`, () => has(/Recherche en ligne indisponible/));
  if (answer && calls === before) throw new Error(`Aucune requête n’est partie : ${name}`);
  await lumo('mes stats', /\d+ jeux, /);
  ok(name);
}

// Saisie à la main d'un jeu inconnu de tous.
await search('');
type(document.querySelector('input[aria-label="Nom du jeu à pré-remplir"]'), 'Jeu inconnu');
(await until('le bouton de création', () => { const b = button(/Créer la fiche|Pré-remplir/); return b && !b.disabled && b; })).click();
(await until('la fiche pré-remplie', () => has(/Compléter « Jeu inconnu »/) && button(/Ajouter à ma ludothèque/))).click();
await until('la fiche enregistrée', () => /#\/jeu\//.test(location.hash) && has(/Jeu inconnu/));
ok('jeu saisi à la main');

window.fetch = realFetch;
go('');
await new Promise((r) => setTimeout(r, 1500));
return JSON.stringify(report);
