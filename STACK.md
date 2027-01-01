# Ludothèque : stack

| Couche | Choix | Pourquoi |
|---|---|---|
| Écrans | React, Vite, TypeScript strict | Un seul code pour le web, l'iPhone et Android |
| Apparence | CSS écrit à la main, Londrina Solid et Atkinson Hyperlegible Next (OFL), icônes Lucide (ISC) | Voir `DESIGN.md` |
| Cœur métier | `src/core`, TypeScript sans framework | Testé seul, réutilisable |
| Apps | Capacitor, avec un module natif (IA du téléphone, lecture de texte) | Évite d'écrire l'app trois fois |
| Données | IndexedDB sur l'appareil, doublé d'un fichier dans les apps | Aucun compte, marche sans réseau |
| Catalogue | Wikidata (CC0), embarqué ; Open Products Facts pour les codes inconnus | Licences libres, recherche sans réseau |
| Service | Cloudflare Worker (`worker/`), offre gratuite | IA de la version web, plafonnée |
| Hébergement | GitHub Pages | Gratuit, mis en ligne à chaque fusion sur `dev` |
| CI/CD | GitHub Actions | Gratuit pour un dépôt public, Mac compris |

Les choix qui engagent le projet ont chacun un fichier dans `decisions/`.
