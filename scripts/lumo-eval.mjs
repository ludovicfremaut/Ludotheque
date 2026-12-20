// Compare les modèles de vision gratuits sur de vraies photos de boîtes, via le Worker Lumo.
// Lancé par .github/workflows/lumo-eval.yml.
const URL = 'https://ludotheque-lumo.fremaut.workers.dev/identify';
const UA = 'LudothequeLumoCI/1.0 (github.com/ludovicfremaut/Ludotheque)';
const MODELS = (process.env.MODELS || '@cf/google/gemma-4-26b-a4b-it,@cf/meta/llama-4-scout-17b-16e-instruct,@cf/mistralai/mistral-small-3.1-24b-instruct,@cf/thinkingmachines/inkling-2-small').split(',');
const PAGES = ['Ticket_to_Ride_(board_game)', 'Pandemic_(board_game)', 'Azul_(board_game)', '7_Wonders_(board_game)', 'Dixit_(board_game)', 'Codenames_(board_game)', 'Splendor_(game)', 'Wingspan_(board_game)', 'Catan', 'Carcassonne_(board_game)', 'Terraforming_Mars_(board_game)', 'Dobble'];

async function pageImage(page) {
  const u = `https://en.wikipedia.org/w/api.php?action=query&format=json&titles=${page}&prop=pageimages&piprop=thumbnail&pithumbsize=900`;
  const d = await (await fetch(u, { headers: { 'User-Agent': UA } })).json();
  return Object.values(d.query?.pages ?? {})[0]?.thumbnail?.source;
}

const score = {};
for (const page of PAGES) {
  const url = await pageImage(page).catch(() => null);
  if (!url) { console.log(`\n## ${page}: aucune image`); continue; }
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  const mime = res.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
  const image = `data:${mime === 'image/png' ? 'image/png' : 'image/jpeg'};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  console.log(`\n## ${page} (${url.split('/').pop()})`);
  for (const model of MODELS) {
    const t = Date.now();
    const r = await fetch(URL, { method: 'POST', headers: { Origin: 'https://ludovicfremaut.github.io', 'Content-Type': 'application/json' }, body: JSON.stringify({ image, model }) });
    const j = await r.json().catch(() => ({}));
    const g = j.game ?? {};
    const ok = g.name && page.toLowerCase().replace(/_\(.*/, '').split('_')[0].slice(0, 5) === g.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5).replace(/^(.{0})/, '$1') ;
    score[model] = (score[model] ?? 0) + (ok ? 1 : 0);
    console.log(`  ${model}: ${((Date.now() - t) / 1000).toFixed(1)}s ${r.status} ${g.name ?? ''} (${g.confidence ?? '-'}) ${j.error ?? ''} ${j.detail ?? ''} ${g.debug ? 'DEBUG ' + String(g.debug).slice(0, 200) : ''}`);
  }
}
console.log('\nScore (approx.) :', score);
// rev
