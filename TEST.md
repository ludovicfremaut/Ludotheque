# Ludothèque : tester

## En local

| Commande | Résultat attendu |
|---|---|
| `npm ci && npm test` | Tous les tests passent |
| `npm run build` | Types corrects, `dist/` fabriqué |
| `cd worker && npm ci && npx tsc --noEmit` | Aucune erreur |
| `npm run dev` | L'app sur <http://localhost:5173> |

## Dans la CI

- **CI & déploiement**, à chaque PR : recherche de secrets sur tout l'historique, tests, types, fabrication.
- **Apps iPhone et Android**, quand l'app change : fabrique les deux apps, les lance dans un émulateur et un simulateur, et y rejoue `scripts/app-check.js` puis `scripts/app-check-offline.js` (sans réseau, serveur en panne ou muet). Captures dans les artefacts.

## En ligne

<https://ludovicfremaut.github.io/Ludotheque/>, au téléphone et à l'ordinateur :

1. « Essayer avec une collection de démo » : 20 jeux sur l'étagère.
2. Tirage, puis « Lancer le tirage » : un jeu sort.
3. Ajouter, taper « Skyjo » : le jeu est proposé et s'ajoute.
4. Fermer, couper le réseau, rouvrir : la collection est là.
