// Pilote l'app dans l'émulateur Android par le débogage de sa WebView, lance scripts/app-check.js deux fois,
// puis scripts/app-check-offline.js en mode avion.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const APP = 'fr.letempsdunsite.ludotheque';
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1e8 });
const sh = (cmd) => adb('shell', cmd).toString().trim();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const check = readFileSync(new URL('app-check.js', import.meta.url), 'utf8');
mkdirSync('captures', { recursive: true });
const photo = (name) => writeFileSync(`captures/${name}.png`, adb('exec-out', 'screencap', '-p'));

async function page() {
  for (let i = 0; i < 60; i++, await wait(1000)) {
    const pid = sh(`pidof ${APP} || true`);
    if (!pid) continue;
    try {
      adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`);
      const tabs = await (await fetch('http://127.0.0.1:9222/json')).json();
      const tab = tabs.find((t) => t.url.startsWith('https://localhost'));
      if (tab) return tab.webSocketDebuggerUrl;
    } catch {
      /* la WebView démarre */
    }
  }
  throw new Error("L'app ne s'est pas ouverte");
}
async function run(expression) {
  const ws = new WebSocket(await page());
  await new Promise((ok, ko) => ((ws.onopen = ok), (ws.onerror = ko)));
  const answer = new Promise((ok) => (ws.onmessage = (m) => ok(JSON.parse(m.data))));
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  const { result, error } = await answer;
  ws.close();
  if (error || result.exceptionDetails) throw new Error(JSON.stringify(error ?? result.exceptionDetails, null, 1));
  return JSON.parse(result.result.value);
}

try {
  for (const first of [true, false]) {
    sh(`am force-stop ${APP}`);
    sh(`am start -W -n ${APP}/.MainActivity`);
    const report = await run(`(async () => {${check}\n})()`);
    console.log(report);
    photo(first ? 'android-1-premier-lancement' : 'android-2-relance');
    if (report.first !== first) throw new Error('La collection n’a pas été gardée entre deux lancements');
  }
  // Troisième lancement en mode avion : Wi-Fi et données coupés, app relancée de zéro.
  const offline = readFileSync(new URL('app-check-offline.js', import.meta.url), 'utf8');
  sh(`am force-stop ${APP}`);
  sh('cmd connectivity airplane-mode enable');
  sh('svc wifi disable; svc data disable');
  await wait(5000);
  sh(`am start -W -n ${APP}/.MainActivity`);
  console.log(await run(`(async () => {${offline}\n})()`));
  photo('android-3-mode-avion');
} catch (e) {
  photo('android-erreur');
  console.log(adb('logcat', '-d', '-t', '400', '*:W').toString());
  throw e;
}
