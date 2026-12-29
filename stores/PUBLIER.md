# Publier Ludothèque sur l'App Store et Google Play

Le code, les icônes, les captures, les textes et la fabrication automatique sont prêts. Restent les étapes que seul le titulaire des comptes peut faire.

## 1. Avant tout : les droits sur les données

L'app affiche des jaquettes et des informations venant de Philibert et de BoardGameGeek. Apple ([règle 5.2.2](https://developer.apple.com/app-store/review/guidelines/)) et Google ([propriété intellectuelle](https://support.google.com/googleplay/android-developer/answer/9888072?hl=en)) peuvent en demander la preuve. **Sans ces accords, ne pas envoyer cette version aux stores.** Le fichier robots.txt de Philibert interdit aussi aux robots ses pages de recherche, que le serveur lit.

- **Philibert** : demander un accord écrit (l'app renvoie des acheteurs vers la boutique, c'est un bon argument).
- **BoardGameGeek** : enregistrer l'app et obtenir un accès à leur API : <https://boardgamegeek.com/using_the_xml_api>.

## 2. Google Play

1. Créer un compte développeur : <https://play.google.com/console/signup> (25 $ une seule fois, vérification d'identité).
   - Un compte **professionnel** demande un numéro D-U-N-S (gratuit, délai variable) et évite l'étape des testeurs.
   - Un compte **personnel** récent doit faire tester l'app par **12 personnes pendant 14 jours d'affilée** avant la mise en ligne.
2. Créer la clé d'envoi, une seule fois (par exemple dans [Google Cloud Shell](https://shell.cloud.google.com)), et la garder en lieu sûr :
   ```bash
   keytool -genkeypair -v -keystore envoi.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
   base64 -w0 envoi.jks
   ```
3. Ajouter les secrets du dépôt (*Settings → Secrets and variables → Actions*) : `ANDROID_KEYSTORE_BASE64` (le résultat de la commande précédente) et `ANDROID_KEYSTORE_PASSWORD`.
4. Lancer *Actions → Apps iPhone et Android → Run workflow* sur `dev`, en cochant **Signer et envoyer aux stores**. Télécharger l'artefact `google-play`.
5. Dans la console, vérifier son identité, créer l'app, contrôler que son nom de paquet est [enregistré](https://support.google.com/googleplay/android-developer/answer/16984799?hl=en), remplir la fiche avec [fiche.md](fiche.md) et [captures/](captures/), puis déposer le fichier `.aab` dans *Tests → Tests fermés*.

## 3. App Store

1. S'inscrire à l'Apple Developer Program : <https://developer.apple.com/programs/enroll/> (99 $ par an).
2. Dans [App Store Connect](https://appstoreconnect.apple.com), créer l'app avec l'identifiant `fr.letempsdunsite.ludotheque`. S'il n'est pas proposé, l'enregistrer d'abord dans [Identifiers](https://developer.apple.com/account/resources/identifiers/list).
3. *Utilisateurs et accès → Intégrations → API App Store Connect* : créer une clé avec le rôle **Admin** (nécessaire pour la signature automatique), puis ajouter les secrets du dépôt : `ASC_KEY_P8` (contenu du fichier), `ASC_KEY_ID`, `ASC_ISSUER_ID` et `APPLE_TEAM_ID`.
4. Lancer le même workflow. L'app arrive dans *TestFlight* sans avoir besoin d'un Mac.
5. Déclarer le statut de **professionnel (trader)**, obligatoire pour être distribué dans l'Union européenne : l'adresse, le téléphone et l'e-mail seront affichés sur la fiche.
6. Remplir la fiche avec [fiche.md](fiche.md), choisir la version de TestFlight et envoyer en validation.

## 4. Mises à jour

Augmenter `version` dans `package.json`, fusionner dans `dev`, puis relancer le workflow. Le numéro de fabrication augmente tout seul.

## 5. Qui paie l'IA ?

| | IA utilisée | Coût pour l'éditeur |
|---|---|---|
| App iPhone et Android | Celle du téléphone (Apple Intelligence, Gemini Nano), sinon le moteur intégré sans IA | 0 € |
| « Ma propre IA » | Le compte de l'utilisateur (Mistral, OpenAI, Claude ou autre) | 0 € |
| Version web | Workers AI, plafonné par personne et par jour | 0 € (offre gratuite) |

Le serveur refuse les demandes d'IA venant des apps des stores. Il ne leur sert que la recherche de jeux.

## 6. Lire les signalements

Les réponses signalées par les utilisateurs sont dans le tableau de bord Cloudflare : *Workers → ludotheque-lumo → Durable Objects → Data Studio*, table `signalements`. Google demande de s'en servir pour corriger l'app.
