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
controle() { # nom, puis les options d'ecrans.mts
  local nom=$1; shift
  node scripts/ecrans.mts --sortie "ecrans/$nom" "$@" >"ecrans/$nom.txt" 2>&1
}
controle vide --suivre "$u/" & vide=$!
controle pleine --suivre --session ecrans/etat.json "$u/" & pleine=$!
controle recherche --session ecrans/etat.json "$u/#/collection?recherche=introuvable" "$u/#/tirage?avec=tournoi" "$u/#/tirage?avec=premier" "$u/confidentialite.html" "$u/assistance.html" & recherche=$!
rate=0
for nom in vide pleine recherche; do
  wait "${!nom}" || rate=1
  echo "== $nom"; cat "ecrans/$nom.txt"
done
exit $rate
