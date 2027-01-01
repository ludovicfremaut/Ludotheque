// Prépare une copie de l'app qui s'ouvre avec la collection d'exemple, pour le contrôle des écrans et les captures.
// Usage : node scripts/collection-essai.mjs <adresse de l'app> <dossier à créer>
//
// Pourquoi pas une session Playwright (`storageState`) : en la rouvrant, il perd l'IndexedDB environ une fois sur cinquante
// (7 sur 336, page sans l'app, le 01/01/2027). L'écran s'ouvrait vide, et le contrôle refusait une page juste.
import assert from 'node:assert/strict';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const [url, dir] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const ctx = await browser.newContext({ locale: 'fr-FR', serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.goto(url);
await page.getByRole('button', { name: /démo/ }).click();
await page.getByText(/20 jeux sur l/).first().waitFor();
await page.waitForTimeout(800); // laisse l'enregistrement se terminer
const saved = await page.evaluate(
  () =>
    new Promise((done, fail) => {
      const open = indexedDB.open('keyval-store');
      open.onerror = fail;
      open.onsuccess = () => {
        const read = open.result.transaction('keyval').objectStore('keyval').get('ludotheque:v2');
        read.onerror = fail;
        read.onsuccess = () => done(read.result);
      };
    }),
);
await browser.close();
assert.deepEqual(JSON.parse(JSON.stringify(saved)), saved);
assert.ok(saved, 'aucune collection enregistrée');

// La copie enregistre la collection, attend que ce soit écrit, puis lance l'app, inchangée.
const seed = (key, value) =>
  new Promise((done, fail) => {
    const open = indexedDB.open('keyval-store');
    open.onerror = fail;
    open.onupgradeneeded = () => open.result.createObjectStore('keyval');
    open.onsuccess = () => {
      const tx = open.result.transaction('keyval', 'readwrite');
      const store = tx.objectStore('keyval');
      store.count(key).onsuccess = (e) => e.target.result || store.put(value, key);
      tx.oncomplete = () => (open.result.close(), done());
      tx.onerror = fail;
    };
  });
await cp('dist', dir, { recursive: true });
const html = await readFile(join(dir, 'index.html'), 'utf8');
const app = /<script type="module" crossorigin src="([^"]+)"><\/script>/;
assert.match(html, app);
const value = JSON.stringify(saved).replaceAll('<', '\\u003c');
await writeFile(join(dir, 'index.html'), html.replace(app, (_, src) => `<script type="module">await (${seed})('ludotheque:v2', ${value}); await import('${src}');</script>`));
