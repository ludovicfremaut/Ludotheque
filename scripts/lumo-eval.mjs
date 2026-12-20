// Évalue la reconnaissance photo de Lumo sur de vraies boîtes (visuels Philibert), via le Worker déployé.
// Lancé par .github/workflows/lumo-eval.yml.
const WORKER = `${process.env.LUMO_URL || 'https://ludotheque-lumo.fremaut.workers.dev'}/identify`;
const UA = 'Mozilla/5.0 (compatible; LudothequeLumoCI/1.0)';
const MODELS = (process.env.MODELS || 'default').split(',');
// Paires piégeuses : jeu de base, édition, extension. Le produit attendu est le 1er résultat Philibert de la requête.
const GAMES = (process.env.GAMES || ['Colt Express', 'Colt Express Big Box', 'Dixit Odyssey', 'Dixit', '7 Wonders Duel', '7 Wonders', "Azul Pavillon d'été", 'Azul', 'Catane Marins', 'Catane', 'Unlock! Escape Adventures', 'Les Aventuriers du Rail Europe', 'Les Aventuriers du Rail', 'Codenames Duo', 'Codenames', 'Skyjo Action', 'Skyjo', 'Wingspan', 'Ark Nova', 'Splendor Duel'].join('|')).split('|');

async function boxImage(name) {
  const html = await (await fetch(`https://www.philibertnet.com/fr/recherche?search_query=${encodeURIComponent(name)}`, { headers: { 'User-Agent': UA, 'Accept-Language': 'fr-FR' } })).text();
  const imgs = [...html.matchAll(/(https:\/\/[^"' ]+?(?:large|home|medium)_default[^"' ]+?\.jpg)/g)].map((m) => m[1]);
  return imgs[0] ? imgs[0].replace(/(home|medium)_default/, 'large_default') : null;
}

const file = (u) => String(u ?? '').split('/').pop().replace(/\?.*/, '');
let ok = 0, unsure = 0, wrong = 0, total = 0;
for (const name of GAMES) {
  const url = await boxImage(name).catch(() => null);
  if (!url) { console.log(`\n## ${name}: aucune image`); continue; }
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  const image = `data:image/jpeg;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  console.log(`\n## ${name} (${url.split('/').pop()}, ${Math.round(image.length / 1024)} Ko)`);
  for (const model of MODELS) {
    const t = Date.now();
    const r = await fetch(WORKER, { method: 'POST', headers: { Origin: 'https://ludovicfremaut.github.io', 'Content-Type': 'application/json' }, body: JSON.stringify(model === 'default' ? { image } : { image, model }) });
    const j = await r.json().catch(() => ({}));
    const g = j.game ?? {};
    const expected = file(url);
    const verdict = g.exact ? (file(g.image) === expected ? 'OK     ' : 'FAUX   ') : (g.candidates ?? []).some((c) => file(c.image) === expected) ? 'CHOIX  ' : 'INCONNU';
    total++; if (verdict.startsWith('OK')) ok++; else if (verdict.startsWith('FAUX')) wrong++; else unsure++;
    console.log(`  ${verdict} ${((Date.now() - t) / 1000).toFixed(1)}s « ${g.name ?? ''} » ${g.exact ? file(g.image) : `candidats: ${(g.candidates ?? []).map((c) => c.name).join(' | ')}`} ${j.error ?? ''} ${j.detail ?? ''}`);
  }
}
console.log(`\nRésultat : ${ok}/${total} exacts, ${unsure} à choisir par l'utilisateur, ${wrong} FAUX`);
if (wrong) process.exitCode = 1;

