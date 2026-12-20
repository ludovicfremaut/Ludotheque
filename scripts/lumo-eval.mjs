// Compare les modèles Workers AI sur de vraies photos de boîtes (lancé par .github/workflows/lumo-eval.yml).
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env;
const UA = 'LudothequeLumoCI/1.0 (github.com/ludovicfremaut/Ludotheque)';
const MODELS = (process.env.MODELS || '@cf/google/gemma-4-26b-a4b-it,@cf/meta/llama-4-scout-17b-16e-instruct,@cf/thinkingmachines/inkling-2-small,@cf/mistralai/mistral-small-3.1-24b-instruct').split(',');
const QUERIES = ['Carcassonne game box', 'Ticket to Ride board game box', 'Pandemic board game box', 'Azul board game box', '7 Wonders board game box', 'Dixit board game box', 'Catan box', 'Codenames box', 'Splendor board game', 'Dobble'];
const PROMPT = `Identifie ce jeu de société à partir de la photo de sa boîte. Lis d'abord le titre écrit sur la boîte. Réponds UNIQUEMENT avec un objet JSON : {"name": string, "confidence": nombre entre 0 et 1}`;

async function commonsImage(q) {
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=1&gsrsearch=${encodeURIComponent(q)}&prop=imageinfo&iiprop=url|mime&iiurlwidth=900`;
  const d = await (await fetch(u, { headers: { 'User-Agent': UA } })).json();
  const p = Object.values(d.query?.pages ?? {})[0];
  return p?.imageinfo?.[0] ? { title: p.title, url: p.imageinfo[0].thumburl || p.imageinfo[0].url } : null;
}

async function run(model, dataUrl) {
  const t = Date.now();
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: dataUrl } }, { type: 'text', text: PROMPT }] }],
      max_tokens: 300,
      temperature: 0.1,
      chat_template_kwargs: { enable_thinking: false },
    }),
  });
  const j = await r.json();
  const res = j.result ?? j;
  const text = res.response ?? res.choices?.[0]?.message?.content ?? JSON.stringify(j.errors ?? j).slice(0, 200);
  return `${((Date.now() - t) / 1000).toFixed(1)}s ${String(typeof text === 'string' ? text : JSON.stringify(text)).replace(/\s+/g, ' ').slice(0, 160)}`;
}

for (const q of QUERIES) {
  const img = await commonsImage(q).catch(() => null);
  if (!img) { console.log(`\n## ${q}: aucune image`); continue; }
  const res = await fetch(img.url, { headers: { 'User-Agent': UA } });
  const mime = res.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
  const dataUrl = `data:${mime};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  console.log(`\n## ${q} -> ${img.title}`);
  for (const m of MODELS) console.log(`  ${m}: ${await run(m, dataUrl).catch((e) => 'ERR ' + e.message)}`);
}

