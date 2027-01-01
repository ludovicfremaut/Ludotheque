// Fabrique les icônes et écrans de lancement des apps, et les captures des stores.
// Usage : npm run build, puis `node scripts/store-visuels.mjs` (Chrome ou Chromium requis, voir CHROME).
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';

const root = new URL('..', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const svg = await readFile(join(root, 'public/icons/icon.svg'), 'utf8');
const square = svg.replace(' rx="10.5"', '');
const bgOnly = square.replace(/<g id="boites">[\s\S]*?<\/g>/, '');
const artOnly = square.replace(/<rect width="48" height="48"[^>]*>/, '');
if (square === svg || bgOnly === square || artOnly === square) throw new Error('public/icons/icon.svg a changé de forme : adapter ces trois lignes');

async function draw(html, w, h, file, transparent = false) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<style>*{margin:0}body{width:${w}px;height:${h}px;overflow:hidden;${transparent ? '' : 'background:#f6c21c;'}}svg{display:block}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  await mkdir(join(root, file, '..'), { recursive: true });
  await page.screenshot({ path: join(root, file), omitBackground: transparent });
  await page.close();
}
const woff = async (path) => (await readFile(join(root, 'public/polices', path))).toString('base64');
const face = `@font-face{font-family:L;src:url(data:font/woff2;base64,${await woff('londrina-solid-900.woff2')});font-weight:900}`;
const sized = (s, n) => s.replace('<svg ', `<svg width="${n}" height="${n}" `);
const centered = (s, n, box) => `<div style="width:${box}px;height:${box}px;display:grid;place-items:center">${sized(s, n)}</div>`;

if (!process.argv.includes('--captures')) {
  const res = 'android/app/src/main/res';
  for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    const full = 108 * k, old = 48 * k;
    await draw(sized(bgOnly, full), full, full, `${res}/mipmap-${d}/ic_launcher_background.png`);
    // Zone sûre des icônes adaptatives : le dessin tient dans les 66 dp du centre.
    await draw(centered(artOnly, Math.round(76 * k), full), full, full, `${res}/mipmap-${d}/ic_launcher_foreground.png`, true);
    await draw(sized(svg, old), old, old, `${res}/mipmap-${d}/ic_launcher.png`, true);
    await draw(`<div style="border-radius:50%;overflow:hidden;width:${old}px;height:${old}px">${sized(square, old)}</div>`, old, old, `${res}/mipmap-${d}/ic_launcher_round.png`, true);
  }
  const ios = 'ios/App/App/Assets.xcassets';
  await draw(sized(square, 1024), 1024, 1024, `${ios}/AppIcon.appiconset/AppIcon-512@2x.png`);
  await draw(centered(artOnly, 560, 2732), 2732, 2732, `${ios}/Splash.imageset/splash-2732x2732.png`);
  for (const n of [192, 512]) await draw(sized(svg, n), n, n, `public/icons/icon-${n}.png`, true);
  await draw(sized(square, 180), 180, 180, 'public/icons/apple-touch-icon.png');
  await draw(sized(square, 512), 512, 512, 'stores/captures/google-play-icone-512.png');
}

// Captures : la vraie app, avec la collection de démonstration et ses vignettes dessinées.
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  const path = new URL(q.url, 'http://x').pathname;
  const file = await readFile(join(root, 'dist', path === '/' ? 'index.html' : path)).catch(() => null);
  r.writeHead(file ? 200 : 404, { 'Content-Type': types[extname(path)] ?? 'text/html' }).end(file ?? '');
});
await new Promise((ok) => server.listen(0, ok));
const url = `http://localhost:${server.address().port}/`;
// Chaque capture est une boîte de l'étagère : une couleur de DESIGN.md, et son nom en gros.
const SCREENS = [
  ['1-accueil', '', 'Vos jeux, prêts\npour ce soir', '#c12d1a', '#fff'],
  ['2-tirage', '#/tirage', 'Le dé sort\nune boîte', '#1d5a9e', '#fff'],
  ['3-ce-soir', '#/ce-soir', 'Le bon jeu selon\nqui est là', '#1f6b45', '#fff'],
  ['4-collection', '#/collection', 'Toutes vos boîtes,\nrangées', '#ec7f2c', '#1b1a17'],
  ['5-ajouter', '#/ajouter', 'Un nom, un scan\nou une photo', '#7c1f33', '#fff'],
  ['6-stats', '#/statistiques', 'Qui gagne,\net à quoi ?', '#0e6b73', '#fff'],
];
// iPhone 6,9 pouces : 1320 x 2868. Google Play : 1080 x 2160 (rapport 2:1 au plus).
for (const [store, w, h, scale] of [['app-store', 1320, 2868, 3], ['google-play', 1080, 2160, 3]]) {
  const css = { width: 400, height: Math.round((400 * (h * 0.8)) / (w * 0.86)) };
  const ctx = await browser.newContext({ viewport: css, deviceScaleFactor: scale, isMobile: true, hasTouch: true, locale: 'fr-FR', serviceWorkers: 'block' });
  await ctx.route((u) => u.hostname !== 'localhost', (r) => r.abort());
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date().setHours(20, 0, 0, 0)); // l'app salue selon l'heure
  await page.goto(url);
  await page.getByRole('button', { name: /démo/ }).click();
  await page.waitForTimeout(600);
  for (const [name, hash, title, ground, ink] of SCREENS) {
    await page.goto(url + hash);
    await page.waitForTimeout(900);
    const shot = (await page.screenshot()).toString('base64');
    await draw(
      `<style>${face}
      .p{width:${w}px;height:${h}px;box-sizing:border-box;background:${ground};display:flex;flex-direction:column;align-items:center;justify-content:space-between}
      h1{font:900 ${Math.round(w * 0.125)}px/1 L;color:${ink};width:86%;white-space:pre-line;padding-top:${Math.round(h * 0.045)}px}
      img{width:86%;border-radius:${Math.round(w * 0.025)}px ${Math.round(w * 0.025)}px 0 0;display:block}</style>
      <div class="p"><h1>${title}</h1><img src="data:image/png;base64,${shot}"></div>`,
      w, h, `stores/captures/${store}/${name}.png`,
    );
  }
  await ctx.close();
}
const pile = [['#1f6b45', 300, 20, 58], ['#c12d1a', 372, 46, 84], ['#1d5a9e', 330, 6, 66], ['#33312b', 350, 30, 52]];
await draw(
  `<style>${face}div{box-sizing:border-box}</style><div style="position:relative;width:1024px;height:500px;background:#f6c21c;font:900 40px/1 L;color:#1b1a17">
  <div style="position:absolute;left:64px;top:96px"><div style="font-size:124px;line-height:.9">On joue<br>à quoi<br>ce soir ?</div></div>
  <div style="position:absolute;right:56px;bottom:44px;width:424px">${pile.map(([c, w, x, h]) => `<div style="width:${w}px;height:${h}px;margin:0 0 3px ${x}px;border-radius:5px;background:${c}"></div>`).join('')}</div>
  <div style="position:absolute;right:70px;top:76px;font-size:66px">Ludothèque</div>
  <div style="position:absolute;inset:auto 0 0;height:44px;background:#d9a766;border-bottom:14px solid #b07f3f"></div></div>`,
  1024, 500, 'stores/captures/google-play/banniere-1024x500.png',
);
server.close();
await browser.close();
