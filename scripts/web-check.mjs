// Contrôle la version web fabriquée (dist/) dans Chrome : aucune requête vers une boutique ou une base sous droits,
// dix jeux ajoutés par leur nom avec puis sans réseau, écrans sans débordement ni ancien nom.
// Usage : npm run build && npm run check:web
//   npm run check:web jeux | ecrans | maj  pour une seule partie.
//   ANCIENNE=chemin/dist  vérifie aussi qu'une collection créée avec cette version se rouvre intacte après mise à jour.
//   CAPTURES=dossier      enregistre chaque écran, téléphone et ordinateur, préférences claire et sombre.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium, devices } from 'playwright-core';

const DIST = new URL('../dist', import.meta.url).pathname;
const { ANCIENNE, CAPTURES } = process.env;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
/** Seuls serveurs que l'app a le droit d'appeler. */
const ALLOWED = /^(localhost|world\.openproductsfacts\.org|ludotheque-lumo\.fremaut\.workers\.dev)$/;
/** Nom tapé, et nom du catalogue quand il diffère. */
const FULL = { Catane: 'Les Colons de Catane' };
const TEN = ['Catane', 'Dixit', 'Azul', 'Dobble', '7 Wonders', 'Carcassonne', 'Kingdomino', 'Skyjo', 'Uno', 'Monopoly'];
const SCREENS = ['', 'tirage', 'ce-soir', 'collection', 'ajouter', 'prets', 'envies', 'tirage?avec=tournoi', 'tirage?avec=premier', 'statistiques', 'compagnon', 'reglages', 'stats', 'plus'] // les deux dernières : adresses d'avant la 3.0;

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });

/** Sert un dossier, que l'on peut remplacer par un autre à la même adresse, comme une mise en ligne. */
async function serve(dir) {
  const site = { dir };
  const server = createServer(async (q, r) => {
    const path = new URL(q.url, 'http://x').pathname;
    const file = await readFile(join(site.dir, path === '/' ? 'index.html' : path)).catch(() => null);
    r.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[extname(path)] ?? 'text/html', 'Cache-Control': 'no-cache' }).end(file ?? '');
  });
  await new Promise((ok) => server.listen(0, ok));
  return Object.assign(site, { url: `http://localhost:${server.address().port}/`, close: () => server.close() });
}

/** Contexte neuf qui note chaque serveur appelé, y compris par le service worker. */
async function visit(site, options = {}) {
  const ctx = await browser.newContext({ locale: 'fr-FR', ...devices['iPhone 15'], ...options });
  const hosts = new Set();
  ctx.on('request', (r) => /^https?:/.test(r.url()) && hosts.add(new URL(r.url()).hostname));
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(site.url);
  return { ctx, page, hosts, errors };
}
const checkHosts = (hosts) => assert.deepEqual([...hosts].filter((h) => !ALLOWED.test(h)), [], 'serveur non prévu');

const saved = (page) =>
  page.evaluate(
    () =>
      new Promise((ok, ko) => {
        const open = indexedDB.open('keyval-store');
        open.onerror = () => ko(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('keyval').objectStore('keyval').get('ludotheque:v2');
          get.onsuccess = () => (open.result.close(), ok(get.result));
          get.onerror = () => ko(get.error);
        };
      }),
  );

async function add(page, url, typed) {
  const name = FULL[typed] ?? typed;
  await page.goto(`${url}#/`);
  await page.goto(`${url}#/ajouter`);
  await page.getByLabel('Rechercher un jeu').fill(typed);
  await page.locator('.suggest-list button', { has: page.locator(`b:text-is("${name}")`) }).first().click();
  // Joueurs ou durée inconnus du catalogue : la fiche s'ouvre pré-remplie, on l'enregistre.
  const save = page.getByRole('button', { name: 'Ajouter à ma ludothèque' });
  await page.waitForFunction(() => location.hash.startsWith('#/jeu/') || document.querySelector('.notice'));
  const complete = page.url().includes('#/jeu/');
  if (!complete) {
    // Une valeur inconnue du catalogue reste vide : on la saisit, comme la personne.
    for (const label of ['Joueurs min', 'Joueurs max', 'Durée min']) {
      const field = page.getByLabel(label);
      if (!(await field.inputValue())) await field.fill(label === 'Durée min' ? '30' : '2');
    }
    await save.click();
  }
  await page.waitForFunction(() => location.hash.startsWith('#/jeu/'));
  await page.getByRole('heading', { name, exact: true }).waitFor();
  return complete;
}

async function tenGames() {
  for (const offline of [false, true]) {
    const site = await serve(DIST);
    const { ctx, page, hosts, errors } = await visit(site);
    await page.evaluate(() => navigator.serviceWorker.ready);
    if (offline) {
      await page.reload();
      await ctx.setOffline(true);
      site.close();
      await page.reload();
    }
    let direct = 0;
    for (const n of TEN) direct += await add(page, site.url, n);
    await page.waitForTimeout(800);
    assert.equal((await saved(page)).games.length, TEN.length);
    assert.deepEqual(errors, []);
    checkHosts(hosts);
    console.log(`✓ dix jeux ajoutés par leur nom, ${offline ? 'sans' : 'avec'} réseau (${direct} d'un geste, ${TEN.length - direct} par une fiche à compléter) ; serveurs appelés : ${[...hosts].join(', ')}`);
    if (!offline) site.close();
    await ctx.close();
  }
}

async function screens() {
  const site = await serve(DIST);
  const sizes = { telephone: devices['iPhone 15'], petit: { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }, ordinateur: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } } };
  await Promise.all(
    Object.entries(sizes).flatMap(([size, device]) =>
      ['dark', 'light'].map(async (colorScheme) => {
        const { ctx, page, hosts, errors } = await visit(site, { ...device, colorScheme, serviceWorkers: 'block' });
        if (CAPTURES) await mkdir(CAPTURES, { recursive: true });
        const look = async (name) => {
          await page.waitForTimeout(500);
          const [wide, text] = await page.evaluate(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth, document.body.innerText + document.title]);
          assert.ok(wide <= 0, `« ${name} » déborde de ${wide} px (${size})`);
          // Un texte qui sort sans barre de défilement : la page le coupe, et personne ne peut le lire.
          const cut = await page.evaluate(() =>
            [...document.querySelectorAll('main *')]
              .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
              .filter((e) => !e.closest('.reel, .confetti'))
              .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
              .map((e) => e.textContent.trim().slice(0, 40)),
          );
          assert.deepEqual(cut, [], `texte coupé à droite sur « ${name} » (${size})`);
          assert.doesNotMatch(text, /\blumo\b/i, `ancien nom sur « ${name} »`);
          if (CAPTURES && size !== 'petit') await page.screenshot({ path: join(CAPTURES, `${size}-${colorScheme === 'dark' ? 'sombre' : 'clair'}-${name.replace(/\W+/g, '-')}.png`), fullPage: true });
        };
        await look('premier-lancement');
        await page.getByRole('button', { name: /démo/ }).click();
        await page.getByText(/20 jeux sur l/).first().waitFor();
        for (const s of SCREENS) {
          await page.goto(`${site.url}#/${s}`);
          await look(s || 'accueil');
        }
        await page.goto(`${site.url}#/jeu/splendor`);
        await look('fiche');
        // Des états que l'on n'atteint qu'en se servant de l'app.
        await page.goto(`${site.url}#/prets`);
        await page.getByRole('button', { name: 'Rendu' }).click();
        await look('pret-rendu');
        await page.goto(`${site.url}#/tirage`);
        for (let i = 0; i < 16; i++) await page.getByRole('button', { name: 'Joueurs : plus' }).click();
        await page.getByText('Aucune boîte ne convient').waitFor();
        await look('tirage-sans-jeu');
        await page.goto(`${site.url}#/ajouter`);
        await page.getByLabel('Nom du jeu à pré-remplir').fill('Anticonstitutionnellement Vôtre');
        await page.getByRole('button', { name: 'Créer la fiche' }).click();
        await look('fiche-a-remplir');
        for (const label of ['Joueurs min', 'Joueurs max', 'Durée min']) await page.getByLabel(label).fill('3');
        await page.getByRole('button', { name: 'Ajouter à ma ludothèque' }).click();
        await page.getByRole('heading', { name: 'Anticonstitutionnellement Vôtre', exact: true }).waitFor();
        await look('nom-long');
        for (const doc of ['confidentialite', 'assistance']) {
          await page.goto(`${site.url}${doc}.html`);
          await look(doc);
        }
        assert.deepEqual(errors, []);
        checkHosts(hosts);
        await ctx.close();
      }),
    ),
  );
  site.close();
  console.log(`✓ ${SCREENS.length + 8} écrans × téléphone, petit téléphone et ordinateur, en clair et en sombre : ni débordement, ni ancien nom, ni serveur non prévu`);
}

async function update() {
  const site = await serve(ANCIENNE);
  const { ctx, page, hosts, errors } = await visit(site);
  await page.getByRole('button', { name: /démo/ }).click();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(1000);
  const before = await saved(page);
  // La mise en ligne : même adresse, nouveaux fichiers. L'app se met à jour toute seule, on la rouvre.
  site.dir = DIST;
  hosts.clear();
  await page.waitForTimeout(500);
  for (let i = 0; i < 5; i++) {
    await page.goto(`${site.url}#/reglages`);
    await page.reload();
    await page.waitForTimeout(1500);
    if (await page.getByText(`Ludothèque ${version}`).count()) break;
  }
  assert.ok(await page.getByText(`Ludothèque ${version}`).count(), 'la nouvelle version ne s’est pas installée');
  hosts.clear(); // l'ancienne version chargeait des jaquettes chez des tiers ; on ne juge que la nouvelle
  await page.reload();
  for (const s of SCREENS) {
    await page.goto(`${site.url}#/${s}`);
    await page.waitForTimeout(400);
  }
  assert.ok(await page.goto(`${site.url}#/collection`).then(() => page.getByText(before.games[0].name).first().waitFor().then(() => true)));
  const after = await saved(page);
  for (const k of ['games', 'plays', 'loans']) assert.deepEqual(after[k], before[k], `« ${k} » a changé`);
  assert.deepEqual(after.settings.friends, before.settings.friends);
  await page.goto(`${site.url}#/jeu/${before.games[0].id}`);
  await page.getByRole('heading', { name: before.games[0].name, exact: true }).waitFor();
  assert.deepEqual(errors, []);
  checkHosts(hosts);
  console.log(`✓ mise à jour : ${after.games.length} jeux, ${after.plays.length} parties et ${after.loans.length} prêt(s) intacts ; serveurs appelés ensuite : ${[...hosts].join(', ')}`);
  site.close();
  await ctx.close();
}

const parts = { jeux: tenGames, ecrans: screens, ...(ANCIENNE && { maj: update }) };
const wanted = process.argv.slice(2);
await Promise.all(
  Object.entries(parts)
    .filter(([name]) => !wanted.length || wanted.includes(name))
    .map(([name, run]) => run().catch((e) => (console.error(`✗ ${name}`, e), (process.exitCode = 1)))),
);
await browser.close();
process.exit();
