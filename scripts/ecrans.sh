#!/usr/bin/env bash
# Contrôle chaque écran de dist/ à 390, 820, 1180 et 1440 pixels avec scripts/ecrans.mts, en suivant le menu :
# la collection vide, la collection pleine, une recherche sans résultat, et les deux pages légales. Captures dans ecrans/.
# Usage : npm run build && npm run check:ecrans   (Node 22.18 ou plus)
set -uo pipefail
cd "$(dirname "$0")/.."
port=${PORT:-4175}; u=http://localhost:$port; p=http://localhost:$((port + 1)) # vide, et pleine
rm -rf ecrans && mkdir -p ecrans
vite() { node node_modules/vite/bin/vite.js preview --strictPort --bypass-lock "$@" >/dev/null & serveurs+=($!); }
pret() { timeout 60 sh -c "until curl -sf $1/ >/dev/null; do sleep 1; done"; }
serveurs=()
trap 'kill "${serveurs[@]}"; rm -rf ecrans/app' EXIT
vite --port "$port"
pret "$u" && node scripts/collection-essai.mjs "$u/" ecrans/app || exit 1
vite --port $((port + 1)) --outDir ecrans/app
pret "$p" || exit 1
rate=0
# L'un après l'autre : chacun ouvre déjà une douzaine de pages à la fois. Trois ensemble, sur la machine de la CI, et un
# appui sur « Plus » dépasse les deux secondes accordées : le contrôle accusait le menu à tort.
controle() { # nom, puis les options d'ecrans.mts
  local nom=$1; shift
  echo "== $nom"
  node scripts/ecrans.mts --sortie "ecrans/$nom" "$@" 2>&1 || rate=1
}
controle vide --suivre "$u/"
controle pleine --suivre "$p/"
controle recherche "$p/#/collection?recherche=introuvable" "$p/#/tirage?avec=tournoi" "$p/#/tirage?avec=premier" "$p/confidentialite.html" "$p/assistance.html"
exit $rate
