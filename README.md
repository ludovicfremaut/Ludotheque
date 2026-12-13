# 🎲 Ludothèque

**Votre collection de jeux de société, sous la lune.** Une application web (PWA installable) en français, pensée pour devenir une app mobile iOS/Android sans réécriture. Dans l’esprit de Myludo, en plus rapide, plus beau et avec un vrai **tirage au sort**.

Conçu par [letempsdunsite](https://letempsdunsite.fr).

## Fonctionnalités

| | |
|---|---|
| ➕ **Ajout de jeux** | Saisie libre, ajout express depuis un catalogue intégré (65 jeux), **scan du code-barres** (caméra, EAN-13), **photo de la boîte** (lecture du code-barres sur la photo, sinon reconnaissance IA), **import CSV** Myludo / BoardGameGeek / tableur |
| 🗂 **Classement automatique** | Chaque jeu est rangé tout seul par type (coopératif, ambiance, stratégie, familial, duel, solo, enquête…), par durée (express → long) et par complexité (léger, initié, expert). Vue « étagères auto » |
| 🎲 **Tirage au sort** | Machine à sous animée avec 4 modes (équitable, les oubliés, coups de cœur, chaos), « qui est là ? », veto, tournoi de jeux en duels, désignation du premier joueur, jeu du jour |
| ✨ **Ce soir on joue** | Suggestions selon joueurs, temps, âge du plus jeune, complexité, envie, avec un score de correspondance et ses raisons |
| 🔮 **Lumo** | Compagnon IA : répond hors ligne (moteur local) ou via Claude (recherche web des nouveautés, liens d’achat Philibert, reconnaissance des boîtes) |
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
worker/        Proxy Cloudflare Worker vers l’API Claude (Lumo IA)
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

## Lumo IA (optionnel)

```bash
cd worker
npm install
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler deploy
```

Collez ensuite l’adresse du Worker dans **Réglages → Lumo IA**. La clé reste côté serveur.

## Déploiement

- **GitHub Pages** : automatique à chaque push sur `dev` (workflow `CI & déploiement`), une fois Pages activé dans *Settings → Pages → Source : GitHub Actions*. L’app sera alors servie sur `https://ludovicfremaut.github.io/Ludotheque/`.
- **Docker / Traefik** : `docker compose up -d --build` (sert `dist/` avec static-web-server sur `ludotheque.duckdns.org`).

## Licence

MIT © Ludovic F.
