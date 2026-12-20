# 🎲 Ludothèque

**Votre collection de jeux de société, sous la lune.** Une application web (PWA installable) en français, pensée pour devenir une app mobile iOS/Android sans réécriture. Dans l’esprit de Myludo, en plus rapide, plus beau et avec un vrai **tirage au sort**.

Conçu par [letempsdunsite](https://letempsdunsite.fr).

## Fonctionnalités

| | |
|---|---|
| ➕ **Ajout de jeux** | Saisie libre, ajout express depuis un catalogue intégré (65 jeux), **scan du code-barres** (caméra ou saisie du code EAN : catalogue intégré, puis Philibert et bases publiques via Lumo, et pré-remplissage par le nom si le code reste introuvable), **photo de la boîte** (lecture du code-barres sur la photo, sinon reconnaissance IA), **import CSV** Myludo / BoardGameGeek / tableur |
| 🗂 **Classement automatique** | Chaque jeu est rangé tout seul par type (coopératif, ambiance, stratégie, familial, duel, solo, enquête…), par durée (express → long) et par complexité (léger, initié, expert). Vue « étagères auto » |
| 🎲 **Tirage au sort** | Machine à sous animée avec 4 modes (équitable, les oubliés, coups de cœur, chaos), « qui est là ? », veto, tournoi de jeux en duels, désignation du premier joueur, jeu du jour |
| ✨ **Ce soir on joue** | Suggestions selon joueurs, temps, âge du plus jeune, complexité, envie, avec un score de correspondance et ses raisons |
| 🔮 **Lumo** | Compagnon IA : répond hors ligne (moteur local) ou via son IA gratuite Cloudflare Workers AI (nouveautés lues en direct sur Philibert, liens d’achat, reconnaissance des boîtes) |
| 📈 **Suivi** | Parties jouées, champions, prêts, liste d’envies, statistiques, sauvegarde/restauration JSON, export CSV |

Les données restent **sur l’appareil** (IndexedDB). Aucun compte, aucun serveur obligatoire.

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
               tirage pondéré, import/export CSV, compréhension des demandes à Lumo.
               Réutilisable tel quel dans React Native / Expo, un Worker ou des tests.
  data/        Catalogue intégré et flux de nouveautés
  services/    Persistance (adaptateur), scanner, images, client Lumo
  ui/ pages/   Interface React
worker/        Cloudflare Worker de Lumo (Workers AI gratuit + nouveautés Philibert)
```

## Application mobile

Le projet est prêt pour **Capacitor** (même code, même design) :

```bash
npm run cap:sync
npx cap add ios        # une seule fois, nécessite Xcode
npx cap add android    # une seule fois, nécessite Android Studio
npx cap open ios
```

Identifiant d’app : `fr.letempsdunsite.ludotheque`. La persistance passe par `StorageAdapter` (`src/services/storage.ts`) : on peut brancher `@capacitor/preferences` ou SQLite sans toucher au reste. Pour une app Expo/React Native, réutilisez `src/core` tel quel.

## Lumo IA (gratuite, sans clé API)

Lumo tourne sur **Cloudflare Workers AI** (modèle Gemma 4, texte + photo), dans l’offre gratuite de Cloudflare (10 000 neurones par jour, largement suffisant pour une ludothèque). Aucune clé API, aucun abonnement.

- `POST /chat` : conversation, avec la collection en contexte. Quand on parle de nouveautés ou d’achats, le Worker lit les pages *Nouveaux produits* et *À venir* de Philibert (cache 6 h) et les donne au modèle, avec les liens d’achat.
- `POST /identify` : reconnaissance d’une boîte de jeu en photo.
- `GET /news` : nouveautés Philibert lues en direct.

```bash
cd worker
npm install
npx wrangler deploy
```

L’adresse du Worker est intégrée à l’app au build (`VITE_LUMO_ENDPOINT`). On peut la remplacer dans **Réglages → Lumo IA**. Seules les origines listées dans `ALLOWED_ORIGINS` peuvent consommer le quota.

## Déploiement

- **GitHub Pages** : automatique à chaque push sur `dev` (workflow `CI & déploiement`), une fois Pages activé dans *Settings → Pages → Source : GitHub Actions*. L’app sera alors servie sur `https://ludovicfremaut.github.io/Ludotheque/`.

## Licence

MIT © Ludovic F.
