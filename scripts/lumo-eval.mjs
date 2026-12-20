// Évalue la reconnaissance photo de Lumo sur de vraies boîtes (visuels Philibert), via le Worker déployé.
// Lancé par .github/workflows/lumo-eval.yml.
const WORKER = `${process.env.LUMO_URL || 'https://ludotheque-lumo.fremaut.workers.dev'}/identify`;
const UA = 'Mozilla/5.0 (compatible; LudothequeLumoCI/1.0)';
const MODELS = (process.env.MODELS || 'default').split(',');
const GAMES = ['Azul', 'Dixit', 'Les Aventuriers du Rail Europe', 'Pandemic', 'Splendor', '7 Wonders', 'Codenames', 'Skyjo', 'Catan', 'Wingspan', 'Ark Nova', 'Cascadia'];

async function boxImage(name) {
  const html = await (await fetch(`https://www.philibertnet.com/fr/recherche?search_query=${encodeURIComponent(name)}`, { headers: { 'User-Agent': UA, 'Accept-Language': 'fr-FR' } })).text();
  const imgs = [...html.matchAll(/(https:\/\/[^"' ]+?(?:large|home|medium)_default[^"' ]+?\.jpg)/g)].map((m) => m[1]);
  return imgs[0] ? imgs[0].replace(/(home|medium)_default/, 'large_default') : null;
}

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
let ok = 0, total = 0;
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
    const good = !!g.name && (norm(g.name).includes(norm(name).slice(0, 6)) || norm(name).includes(norm(g.name).slice(0, 6)));
    total++; if (good) ok++;
    console.log(`  ${good ? 'OK ' : 'KO '} ${model}: ${((Date.now() - t) / 1000).toFixed(1)}s ${r.status} « ${g.name ?? ''} » (${g.confidence ?? '-'}) jaquette=${g.coverFrom ?? 'non'} ${g.image ? String(g.image).slice(0, 90) : ''} ${j.error ?? ''} ${j.detail ?? ''}`);
  }
}
console.log(`\nRésultat : ${ok}/${total} reconnus`);

