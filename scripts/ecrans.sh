#!/usr/bin/env bash
# Contrôle chaque écran de dist/ à 390, 820, 1180 et 1440 pixels avec scripts/ecrans.mts, en suivant le menu :
# la collection vide, la collection pleine, une recherche sans résultat, et les deux pages légales. Captures dans ecrans/.
# Usage : npm run build && npm run check:ecrans   (Node 22.18 ou plus)
set -uo pipefail
cd "$(dirname "$0")/.."
port=${PORT:-4175}; u=http://localhost:$port
rm -rf ecrans && mkdir -p ecrans
node node_modules/vite/bin/vite.js preview --port "$port" --strictPort >/dev/null & serveur=$!
trap 'kill $serveur; rm -f "ecrans/etat.json"' EXIT
timeout 60 sh -c "until curl -sf $u/ >/dev/null; do sleep 1; done" || exit 1
node scripts/collection-essai.mjs "$u/" ecrans/etat.json || exit 1
rate=0
# L'un après l'autre : chacun ouvre déjà une douzaine de pages à la fois. Trois ensemble, sur la machine de la CI, et un
# appui sur « Plus » dépasse les deux secondes accordées : le contrôle accusait le menu à tort.
controle() { # nom, puis les options d'ecrans.mts
  local nom=$1; shift
  echo "== $nom"
  node scripts/ecrans.mts --sortie "ecrans/$nom" "$@" 2>&1 || rate=1
}
controle vide --suivre "$u/"
controle pleine --suivre --session ecrans/etat.json "$u/"
controle recherche --session ecrans/etat.json "$u/#/collection?recherche=introuvable" "$u/#/tirage?avec=tournoi" "$u/#/tirage?avec=premier" "$u/confidentialite.html" "$u/assistance.html"
exit $rate
