// Vérifie l'app installée (émulateur Android ou simulateur iPhone). Corps d'une fonction async exécutée
// dans la page de l'app : renvoie un compte rendu en JSON, ou lève une erreur. Voir .github/workflows/apps.yml.
const until = async (what, test, ms = 60000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) {
    const found = await test();
    if (found) return found;
  }
  throw new Error(`Attendu en vain : ${what}. Écran : ${document.body.innerText.slice(0, 300)}`);
};
const button = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.textContent));
const has = (re) => re.test(document.body.innerText);
const { PhoneAi } = window.Capacitor.Plugins;
const report = { platform: window.Capacitor.getPlatform() };

// Au premier lancement l'étagère est vide ; au second, la collection doit être encore là.
await until('démo ou collection', () => button(/démo/) || has(/20 jeux sur l/));
report.first = !!button(/démo/);
if (report.first) {
  button(/démo/).click();
  await until('collection de démonstration', () => has(/20 jeux sur l/));
}

// IA du téléphone : absente d'un émulateur, mais le module doit répondre.
report.phoneAi = (await PhoneAi.status()).state;

// Lecture d'un titre sur une image, sur l'appareil.
const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 600 });
const c = canvas.getContext('2d');
c.fillStyle = '#fff';
c.fillRect(0, 0, 900, 600);
c.fillStyle = '#000';
c.font = 'bold 130px sans-serif';
c.fillText('AKROPOLIS', 40, 250);
c.font = '40px sans-serif';
c.fillText('2 - 4 joueurs', 60, 450);
const { lines } = await PhoneAi.readText({ image: canvas.toDataURL('image/jpeg').split(',')[1] });
report.lines = lines;
if (!lines.some((l) => /akropolis/i.test(l.text) && l.height > 0.1)) throw new Error(`Titre mal lu : ${JSON.stringify(lines)}`);

// Gobelune répond, sans jamais passer par l'IA de la version web.
location.hash = '#/compagnon';
const chip = await until('Gobelune', () => button(/Mes stats/));
report.engine = document.querySelector('.engine').textContent;
if (/IA connectée/.test(report.engine)) throw new Error('L’app des stores ne doit pas utiliser l’IA de la version web');
chip.click();
await until('réponse de Gobelune', () => has(/20 jeux, /));

// Réglages : la section IA s'affiche.
location.hash = '#/reglages';
await until('réglages IA', () => has(/L’IA de Gobelune/));

// Aucun écran ne déborde sur le côté.
for (const page of ['', 'tirage', 'ce-soir', 'collection', 'ajouter', 'statistiques', 'compagnon', 'reglages']) {
  location.hash = `#/${page}`;
  await new Promise((r) => setTimeout(r, 500));
  const { scrollWidth, clientWidth } = document.documentElement;
  if (scrollWidth > clientWidth) throw new Error(`L'écran « ${page} » déborde : ${scrollWidth} > ${clientWidth}`);
}

// Le service qui reçoit les signalements accepte l'app.
const service = await fetch('https://ludotheque-lumo.fremaut.workers.dev/');
report.service = service.status;
if (!service.ok) throw new Error(`Service injoignable : ${service.status}`);
location.hash = '#/';
await new Promise((r) => setTimeout(r, 1500)); // laisse l'enregistrement se terminer
return JSON.stringify(report);
