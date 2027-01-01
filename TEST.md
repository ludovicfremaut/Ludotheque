# Ludothèque : tester

## En local

| Commande | Résultat attendu |
|---|---|
| `npm ci && npm test` | Tous les tests passent |
| `npm run build` | Types corrects, `dist/` fabriqué |
| `npm run build && npm run check:web` | Dans Chrome : dix jeux ajoutés avec puis sans réseau, chaque écran sans débordement, aucun serveur non prévu |
| `npm run build && npm run check:ecrans` | Chaque page, en suivant le menu, à 390, 820, 1180 et 1440 px : ni KO ni couleur interdite. Collection vide, pleine, recherche sans résultat. Images dans `ecrans/` |
| `npm run build && bash scripts/captures.sh` | Refait `docs/captures`, une image par page |
| `cd worker && npm ci && npx tsc --noEmit` | Aucune erreur |
| `npm run dev` | L'app sur <http://localhost:5173> |

## Dans la CI

- **CI & déploiement**, à chaque PR : recherche de secrets sur tout l'historique, tests, types, fabrication, contrôle des écrans, app dans Chrome.
- **Apps iPhone et Android**, quand l'app change : fabrique les deux apps, les lance dans un émulateur et un simulateur, et y rejoue `scripts/app-check.js` puis `scripts/app-check-offline.js` (sans réseau, serveur en panne ou muet). Captures dans les artefacts.

Après un changement du stockage, `ANCIENNE=chemin/dist npm run check:web maj` ouvre une collection créée avec une version précédente.

## En ligne

<https://ludovicfremaut.github.io/Ludotheque/>, au téléphone et à l'ordinateur :

1. « Essayer avec une collection de démo » : 20 jeux sur l'étagère.
2. Tirage au sort, puis « Lancer le tirage » : un jeu sort.
3. Ajouter, taper « Skyjo » : le jeu est proposé, la durée est à compléter, il s'ajoute.
4. Fermer, couper le réseau, rouvrir : la collection est là.
