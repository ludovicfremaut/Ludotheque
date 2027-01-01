# Ludothèque

**On joue à quoi ce soir ?** Votre collection de jeux de société, et un dé pour choisir. Une application web (PWA installable) et des apps iPhone et Android, en français. Dans l’esprit de Myludo, en plus rapide et avec un vrai **tirage au sort**.

Conçu par [letempsdunsite](https://letempsdunsite.fr).

## Fonctionnalités

| | |
|---|---|
| **Ajout de jeux** | Saisie libre, ajout express depuis un catalogue intégré (5 950 jeux, sans réseau), **scan du code-barres** (catalogue, puis Open Products Facts), **photo de la boîte** (titre lu, puis cherché dans le catalogue), **import CSV** Myludo / BoardGameGeek / tableur |
| **Classement automatique** | Chaque jeu est rangé tout seul par type (coopératif, ambiance, stratégie, familial, duel, solo, enquête…), par durée (express → long) et par complexité (léger, initié, expert). Vue « étagères auto » |
| **Tirage au sort** | Une pile de boîtes qui défile, avec 4 modes (équitable, les oubliés, coups de cœur, chaos), « qui est là ? », veto, tournoi de jeux en duels, désignation du premier joueur, jeu du jour |
| **Ce soir on joue** | Suggestions selon joueurs, temps, âge du plus jeune, complexité, envie, avec un score de correspondance et ses raisons |
| **Gobelune** | Compagnon IA : utilise l’IA de l’utilisateur, celle du téléphone ou celle de la version web, et répond toujours, même sans IA |
| **Suivi** | Parties jouées, champions, prêts, liste d’envies, statistiques, sauvegarde/restauration JSON, export CSV |

Les données restent **sur l’appareil** (IndexedDB). Aucun compte, aucun serveur obligatoire.

![L’accueil de Ludothèque](docs/captures/accueil-1440.png)

## Démarrer

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests du cœur métier
npm run build      # build de production dans dist/
```

## Architecture

```
src/
  core/        Cœur métier en TypeScript pur, sans React : types, classement, suggestions,
               tirage pondéré, import/export CSV, compréhension des demandes au compagnon.
               Réutilisable tel quel dans React Native / Expo, un Worker ou des tests.
  data/        Catalogue intégré, tiré de Wikidata par `npm run catalogue`
  services/    Persistance (adaptateur), scanner, images, service en ligne
  ui/ pages/   Interface React
worker/        Service en ligne de la version web (Cloudflare Workers AI, gratuit)
```

## Apps iPhone et Android

Même code que le web, emballé par **Capacitor** (projets `ios/` et `android/`). Identifiant : `fr.letempsdunsite.ludotheque`. **Pour publier : [stores/PUBLIER.md](stores/PUBLIER.md).**

```bash
npm run cap:sync       # Node 24 ou plus
npx cap open ios       # Xcode 26 ou plus
npx cap open android   # Android Studio
```

Le workflow `Apps iPhone et Android` fabrique les deux apps, les lance dans un émulateur et un simulateur, puis vérifie le démarrage, la sauvegarde, la lecture d'une boîte et le compagnon (`scripts/app-check.js`). `node scripts/store-visuels.mjs` refait les icônes et les captures.

## Quelle IA répond ?

| Priorité | IA | Où |
|---|---|---|
| 1 | **Celle de l'utilisateur**, branchée dans les Réglages (Mistral, OpenAI, Claude ou service compatible). La clé reste sur l'appareil. | Partout |
| 2 | **Celle du téléphone** : Apple Intelligence ou Gemini Nano, gratuite et privée | Apps des stores |
| 2 | **Workers AI** (Gemma 4), après accord et dans la limite gratuite | Version web seulement |
| 3 | **Le moteur intégré**, sans IA | Partout |

## Service en ligne (`worker/`)

- `POST /chat`, `POST /identify`, `POST /enrich` : IA de la version web, refusée aux apps des stores.
- `POST /report` : signalement d'une réponse d'IA.

L'offre gratuite de Cloudflare donne 10 000 neurones par jour. `PERSON_LIMIT` et `TOTAL_LIMIT` (`worker/wrangler.toml`) plafonnent l'usage par personne et au total. Au-delà, Gobelune répond sans IA.

L'adresse du service est fixée à la fabrication (`VITE_SERVICE_URL`). Seules les origines de `ALLOWED_ORIGINS` sont servies.

## Déploiement

- **GitHub Pages** : automatique à chaque push sur `dev` (workflow `CI & déploiement`), une fois Pages activé dans *Settings → Pages → Source : GitHub Actions*. L’app sera alors servie sur `https://ludovicfremaut.github.io/Ludotheque/`.

## Données

Jeux : [Wikidata](https://www.wikidata.org), licence CC0. Codes-barres absents du catalogue : [Open Products Facts](https://world.openproductsfacts.org), licence ODbL. Vignettes dessinées pour l'app. Voir [decisions/0002](decisions/0002-catalogue-libre.md).

## Licence

MIT © Ludovic F.
