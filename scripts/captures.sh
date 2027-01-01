#!/usr/bin/env bash
# Refait docs/captures : une image par page, à 390, 820 et 1440 pixels, avec la collection d'exemple.
# Usage : npm run build && bash scripts/captures.sh   (Node 22.18 ou plus)
set -euo pipefail
cd "$(dirname "$0")/.."
node node_modules/vite/bin/vite.js preview --port 4174 >/dev/null & serveur=$!
trap 'kill $serveur' EXIT
timeout 60 sh -c 'until curl -sf http://localhost:4174/ >/dev/null; do sleep 1; done'
u=http://localhost:4174
rm -rf ecrans docs/captures && mkdir -p ecrans docs/captures
node scripts/collection-essai.mjs $u/ etat-captures.json
node scripts/ecrans.mts --session etat-captures.json --sortie ecrans $u/ $u/#/{collection,tirage,ce-soir,compagnon,ajouter,envies,prets,statistiques,reglages,jeu/splendor} "$u/#/collection?recherche=introuvable" "$u/#/tirage?avec=tournoi" "$u/#/tirage?avec=premier" $u/{confidentialite,assistance}.html || true &
node scripts/ecrans.mts --sortie ecrans/vide $u/ || true &
wait %2 %3
for l in 390 820 1440; do
  for f in ecrans/*-$l.png; do cp "$f" docs/captures/; done
  cp ecrans/vide/accueil-$l.png docs/captures/premier-lancement-$l.png
done
cp ecrans/accueil-390-menu.png docs/captures/menu-ouvert-390.png
rm -rf ecrans etat-captures.json
