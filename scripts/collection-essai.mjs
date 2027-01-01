// Enregistre la session d'une collection d'exemple, pour le contrôle des écrans (scripts/ecrans.mts --session).
// Usage : node scripts/collection-essai.mjs <adresse de l'app> <fichier à écrire>
import { chromium } from 'playwright-core';

const [url, file] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const ctx = await browser.newContext({ locale: 'fr-FR', serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.goto(url);
await page.getByRole('button', { name: /démo/ }).click();
await page.getByText(/20 jeux sur l/).first().waitFor();
await page.waitForTimeout(800); // laisse l'enregistrement se terminer
await ctx.storageState({ path: file, indexedDB: true });
await browser.close();
