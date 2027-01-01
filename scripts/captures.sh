#!/usr/bin/env bash
# Refait docs/captures : une image par page, à 390, 820 et 1440 pixels, avec la collection d'exemple.
# Usage : npm run build && bash scripts/captures.sh   (Node 22.18 ou plus)
set -euo pipefail
cd "$(dirname "$0")/.."
u=http://localhost:4174; p=http://localhost:4173 # vide, et pleine
vite() { node node_modules/vite/bin/vite.js preview --strictPort --bypass-lock "$@" >/dev/null & serveurs+=($!); }
pret() { timeout 60 sh -c "until curl -sf $1/ >/dev/null; do sleep 1; done"; }
serveurs=()
trap 'kill "${serveurs[@]}"' EXIT
rm -rf ecrans docs/captures && mkdir -p ecrans docs/captures
vite --port 4174
pret $u
node scripts/collection-essai.mjs $u/ ecrans/app
vite --port 4173 --outDir ecrans/app
pret $p
node scripts/ecrans.mts --sortie ecrans $p/ $p/#/{collection,tirage,ce-soir,compagnon,ajouter,envies,prets,statistiques,reglages,jeu/splendor} "$p/#/collection?recherche=introuvable" "$p/#/tirage?avec=tournoi" "$p/#/tirage?avec=premier" $p/{confidentialite,assistance}.html || true
node scripts/ecrans.mts --sortie ecrans/vide $u/ || true
for l in 390 820 1440; do
  for f in ecrans/*-$l.png; do cp "$f" docs/captures/; done
  cp ecrans/vide/accueil-$l.png docs/captures/premier-lancement-$l.png
done
cp ecrans/accueil-390-menu.png docs/captures/menu-ouvert-390.png
rm -rf ecrans
