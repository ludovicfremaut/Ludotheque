# Ce qui te reste à faire

L'app, les fiches, les captures et la fabrication automatique sont prêtes. Voici tes gestes, dans l'ordre. Les libellés de Google sont ceux de son aide en français. L'aide d'Apple n'existe plus qu'en anglais : ses libellés sont donnés en anglais, ton écran peut les traduire.

Tu as déjà les deux comptes développeur : rien à payer pour cette étape.

## 1. Vérifier le nom (5 minutes)

Cherche « Gobelune » sur [data.inpi.fr](https://data.inpi.fr/) et sur [TMview](https://www.tmdn.org/tmview/). S'il est déjà déposé pour un jeu ou un logiciel, dis-le : le second choix est « Lancelune ».

## 2. Déclarer ton statut de vendeur

Ton app affiche ton nom d'entreprise : tu es un professionnel. Ton adresse, ton téléphone et ton mail seront visibles sur les fiches.

- **Apple** : [App Store Connect](https://appstoreconnect.apple.com), *Business*, onglet *Agreements*, partie *Compliance*, *Digital Services Act*, puis *Complete Compliance Requirements*. Choisis *This is a trader account*. Une boîte postale est acceptée, avec un justificatif.
- **Google** : [Play Console](https://play.google.com/console), *Gérer le compte*, *Détails du compte*, *À propos de vous*. Date limite pour un compte existant : 1er février 2027.

## 3. Poser les clés

Une seule fois. Elles se collent dans GitHub, jamais dans une conversation. Page : [secrets du dépôt](https://github.com/ludovicfremaut/Ludotheque/settings/secrets/actions), bouton *New repository secret*.

**Android.** Ouvre [Google Cloud Shell](https://shell.cloud.google.com) et lance :

```bash
keytool -genkeypair -v -keystore envoi.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 envoi.jks
```

| Nom du secret | Valeur |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Le long texte affiché par la seconde commande |
| `ANDROID_KEYSTORE_PASSWORD` | Le mot de passe que tu as choisi |

Garde aussi le fichier `envoi.jks` et son mot de passe dans ton gestionnaire de mots de passe.

**iPhone.** Dans App Store Connect : *Users and Access*, *Integrations*, *Team Keys*, *Generate API Key*. Donne-lui l'accès *Admin*, nécessaire pour signer sans Mac. Le fichier ne se télécharge qu'une fois.

| Nom du secret | Valeur |
|---|---|
| `ASC_KEY_P8` | Le contenu du fichier téléchargé |
| `ASC_KEY_ID` | L'identifiant de la clé |
| `ASC_ISSUER_ID` | L'*Issuer ID*, au-dessus de la liste des clés |
| `APPLE_TEAM_ID` | Le *Team ID*, sur [developer.apple.com/account](https://developer.apple.com/account) |

## 4. Créer les deux apps et les essayer sur ton téléphone

1. **Apple** : *Apps*, bouton *+*, *New App*. Plateforme iOS, nom `Ludothèque Gobelune`, langue français, identifiant `fr.letempsdunsite.ludotheque`. S'il n'est pas proposé, enregistre-le dans [Identifiers](https://developer.apple.com/account/resources/identifiers/list).
2. **Google** : *Toutes les applications*, *Créer une application*. Nom `Ludothèque Gobelune`, français, application, gratuite.
3. **GitHub** : [Apps iPhone et Android](https://github.com/ludovicfremaut/Ludotheque/actions/workflows/apps.yml), *Run workflow*, branche `dev`, coche *Signer et envoyer aux stores*.
4. **iPhone** : l'app arrive dans *TestFlight*. Installe-la.
5. **Android** : télécharge `google-play` en bas de la page du workflow. Dans la Play Console, *Tester et publier*, *Tests*, *Tests internes*, dépose le fichier `.aab` et ajoute ton adresse dans l'onglet *Testeurs*.
6. Essaie trois choses sur chaque téléphone : scanner un code-barres, photographier une boîte, rouvrir l'app en mode avion.

## 5. Remplir les fiches

Tout est à recopier depuis [fiche.md](fiche.md) : textes, âge, confidentialité, note à l'examinateur. Les images sont dans [captures/](captures/).

- **Apple** : la page de l'app, puis *App Privacy* et le questionnaire d'âge.
- **Google** : *Fiche Play Store principale*, puis *Surveiller et améliorer*, *Règles et programmes*, *Contenu de l'application*.

## 6. Envoyer

- **Apple** : choisis la version de TestFlight dans *Build*, puis *Add for Review* et *Submit for Review*.
- **Google, compte personnel créé après le 13 novembre 2023** : *Tests fermés*, avec 12 testeurs inscrits pendant 14 jours d'affilée. Ensuite, *Tableau de bord*, *Demander à publier en production*.
- **Google, autre compte** : *Tester et publier*, *Production*.

---

# Pour les agents

**Mise à jour.** Augmenter `version` dans `package.json`, fusionner dans `dev`, relancer le workflow. Le numéro de fabrication augmente seul.

**Qui paie l'IA ?** Personne. Les apps utilisent celle du téléphone, celle que l'utilisateur branche, ou le moteur sans IA. La version web utilise l'offre gratuite de Cloudflare, plafonnée. Le service refuse les demandes d'IA des apps (`decisions/0001-ia-et-stores.md`).

**Signalements.** Dans Cloudflare : *Workers*, `ludotheque-lumo`, *Durable Objects*, *Data Studio*, table `signalements`. Google demande de s'en servir pour corriger l'app.
