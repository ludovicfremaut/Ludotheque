// Fabrique les icônes et écrans de lancement des apps, et les captures des stores.
// Usage : npm run build, puis `node scripts/store-visuels.mjs` (Chrome ou Chromium requis, voir CHROME).
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';

const root = new URL('..', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const svg = await readFile(join(root, 'public/icons/icon.svg'), 'utf8');
const square = svg.replace(' rx="112"', '');
const bgOnly = square.replace(/<circle cx="392"[\s\S]*?<\/g>\s*<\/g>/, '');
const artOnly = square.replace(/<rect width="512" height="512"[^>]*>/, '');

async function draw(html, w, h, file, transparent = false) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<style>*{margin:0}body{width:${w}px;height:${h}px;overflow:hidden;${transparent ? '' : 'background:#070b1d;'}}svg{display:block}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  await mkdir(join(root, file, '..'), { recursive: true });
  await page.screenshot({ path: join(root, file), omitBackground: transparent });
  await page.close();
}
const font = (await readFile(join(root, 'node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2'))).toString('base64');
const face = `@font-face{font-family:F;src:url(data:font/woff2;base64,${font});font-weight:100 900}`;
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

// Captures : la vraie app, avec la collection de démonstration. Les jaquettes d'éditeurs sont bloquées
// (elles ne nous appartiennent pas) : l'app affiche alors ses propres jaquettes dessinées.
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => {
  const path = new URL(q.url, 'http://x').pathname;
  const file = await readFile(join(root, 'dist', path === '/' ? 'index.html' : path)).catch(() => null);
  r.writeHead(file ? 200 : 404, { 'Content-Type': types[extname(path)] ?? 'text/html' }).end(file ?? '');
});
await new Promise((ok) => server.listen(0, ok));
const url = `http://localhost:${server.address().port}/`;
const SCREENS = [
  ['1-accueil', '', 'Toute votre ludothèque,\ndans votre poche'],
  ['2-tirage', '#/tirage', 'On joue à quoi ?\nLe dé décide'],
  ['3-ce-soir', '#/ce-soir', 'Le bon jeu selon les\njoueurs et le temps'],
  ['4-collection', '#/collection', 'Vos jeux, classés\ntout seuls'],
  ['5-ajouter', '#/ajouter', 'Un nom, un scan, une\nphoto : c’est ajouté'],
  ['6-stats', '#/stats', 'Parties, champions,\nprêts : tout est suivi'],
];
// iPhone 6,9 pouces : 1320 x 2868. Google Play : 1080 x 2160 (rapport 2:1 au plus).
for (const [store, w, h, scale] of [['app-store', 1320, 2868, 3], ['google-play', 1080, 2160, 3]]) {
  const css = { width: 400, height: Math.round((400 * (h * 0.8)) / (w * 0.86)) };
  const ctx = await browser.newContext({ viewport: css, deviceScaleFactor: scale, isMobile: true, hasTouch: true, locale: 'fr-FR', serviceWorkers: 'block' });
  await ctx.route((u) => u.hostname !== 'localhost', (r) => r.abort());
  const page = await ctx.newPage();
  await page.goto(url);
  await page.getByRole('button', { name: /démo/ }).click();
  await page.waitForTimeout(600);
  for (const [name, hash, title] of SCREENS) {
    await page.goto(url + hash);
    await page.waitForTimeout(900);
    const shot = (await page.screenshot()).toString('base64');
    await draw(
      `<style>${face}
      .p{width:${w}px;height:${h}px;box-sizing:border-box;background:radial-gradient(120% 60% at 20% 0,#2a2370,#070b1d 70%);display:flex;flex-direction:column;align-items:center;justify-content:space-between}
      h1{font:600 ${Math.round(w * 0.078)}px/1.15 F;color:#fff;text-align:center;white-space:pre-line;padding-top:${Math.round(h * 0.045)}px}
      img{width:86%;border-radius:${Math.round(w * 0.06)}px ${Math.round(w * 0.06)}px 0 0;border:4px solid #3b4274;border-bottom:0;display:block;box-sizing:border-box}</style>
      <div class="p"><h1>${title}</h1><img src="data:image/png;base64,${shot}"></div>`,
      w, h, `stores/captures/${store}/${name}.png`,
    );
  }
  await ctx.close();
}
await draw(
  `<style>${face}</style><div style="width:1024px;height:500px;background:radial-gradient(90% 120% at 15% 0,#2a2370,#070b1d);display:flex;align-items:center;gap:40px;padding:0 70px;box-sizing:border-box">
  ${sized(artOnly, 340)}<div style="color:#fff;font-family:F"><div style="font-size:78px;font-weight:700">Ludothèque</div><div style="font-size:32px;color:#c4b5fd;margin-top:10px">Vos jeux de société, et le dé qui <br>choisit la soirée</div></div></div>`,
  1024, 500, 'stores/captures/google-play/banniere-1024x500.png',
);
server.close();
await browser.close();
