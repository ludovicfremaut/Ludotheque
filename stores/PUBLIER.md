# Ce qui te reste à faire

L'app, les fiches, les captures et la fabrication automatique sont prêtes. Voici tes gestes, dans l'ordre. Les libellés de Google sont ceux de son aide en français. L'aide d'Apple n'existe plus qu'en anglais : ses libellés sont donnés en anglais, ton écran peut les traduire.

Il faut un compte développeur chez Apple et chez Google. **Commence par l'étape 1** : c'est le délai le plus long. Les étapes 2 à 6 et tout le côté iPhone avancent pendant ce temps.

## 1. Passer le compte Google en « organisation »

Google impose 12 testeurs pendant 14 jours aux [comptes personnels créés après le 13 novembre 2023](https://support.google.com/googleplay/android-developer/answer/14151465). La règle ne vise que les comptes personnels.

**Ne crée pas de second compte tout de suite.** L'aide de Google dit qu'un compte personnel [se transforme en compte d'organisation](https://support.google.com/googleplay/android-developer/answer/16260648). Le retour en arrière n'est pas possible. Si tu n'as aucun compte Google Play, crée directement un compte d'organisation.

**Dès maintenant, deux questions à l'assistance Google Play**, depuis l'aide de la Play Console. Google ne répond à aucune des deux dans son aide :

- Une entreprise individuelle est-elle acceptée comme organisation ?
- Un compte personnel transformé en organisation échappe-t-il aux 12 testeurs ?

Ne change pas le type de compte avant d'avoir les réponses. Si c'est non, garde le compte personnel : l'étape 7 dit comment faire avec des testeurs.

**En même temps, le numéro D-U-N-S.** C'est l'identifiant d'entreprise que Google exige. Il est gratuit et peut prendre [jusqu'à 30 jours](https://support.google.com/googleplay/android-developer/answer/13628312).

1. Cherche s'il existe déjà : en France, il est [créé à partir du SIRET](https://www.altares.com/?p=119568). Regarde ta fiche sur [verif.com](https://www.verif.com). S'il y en a plusieurs, prends celui du siège.
2. Sinon, demande-le à [Dun & Bradstreet](https://www.dnb.com). Refuse toute offre payante.
3. Note le nom et l'adresse de cette fiche, à la lettre près. Google demande exactement les mêmes.

**Ensuite, dans la [Play Console](https://play.google.com/console).** Le compte personnel doit être entièrement validé, sans avertissement sur la page d'accueil.

1. *Gérer le compte*, *Détails du compte*, *À propos de vous* : saisis le site de l'entreprise, enregistre, puis *Envoyer une demande de validation*.
2. Une fois le site validé : *Modifier le type de compte*, puis *Créer*, *Créer un profil de paiement*, avec le numéro D-U-N-S.
3. Type *Entreprise*, taille *1-10*, téléphone de l'entreprise. Valide les mails et téléphones demandés, et ton identité si *Détails du compte* le demande.
4. *Associer votre profil de paiement à votre compte de développeur*, *Confirmer*, *Enregistrer*.
5. Attends 72 heures avant d'envoyer l'app.

Seront publics : le nom légal, l'adresse légale, le mail et le téléphone du développeur. La version anglaise de l'aide ajoute le numéro D-U-N-S. **Si l'entreprise est à ton domicile, c'est cette adresse qui s'affiche.**

**Apple : rien à changer.** Une entreprise individuelle [reste en compte individuel](https://developer.apple.com/help/account/membership/program-enrollment), sans D-U-N-S. Le vendeur affiché est ton prénom et ton nom, pas le nom commercial.

## 2. Vérifier le nom (5 minutes)

Cherche « Gobelune » sur [data.inpi.fr](https://data.inpi.fr/) et sur [TMview](https://www.tmdn.org/tmview/). S'il est déjà déposé pour un jeu ou un logiciel, dis-le : le second choix est « Lancelune ».

## 3. Déclarer ton statut de vendeur

Ton app affiche ton nom d'entreprise : tu es un professionnel. Ton adresse, ton téléphone et ton mail seront visibles sur les fiches.

- **Apple** : [App Store Connect](https://appstoreconnect.apple.com), *Business*, onglet *Agreements*, partie *Compliance*, *Digital Services Act*, puis *Complete Compliance Requirements*. Choisis *This is a trader account*. Une boîte postale est acceptée, avec un justificatif.
- **Google** : [Play Console](https://play.google.com/console), *Gérer le compte*, *Détails du compte*, *À propos de vous*. Date limite pour un compte existant : 1er février 2027.

## 4. Poser les clés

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

## 5. Créer les deux apps et les essayer sur ton téléphone

1. **Apple** : *Apps*, bouton *+*, *New App*. Plateforme iOS, nom `Ludothèque Gobelune`, langue français, identifiant `fr.letempsdunsite.ludotheque`. S'il n'est pas proposé, enregistre-le dans [Identifiers](https://developer.apple.com/account/resources/identifiers/list).
2. **Google** : *Toutes les applications*, *Créer une application*. Nom `Ludothèque Gobelune`, français, application, gratuite.
3. **GitHub** : [Apps iPhone et Android](https://github.com/ludovicfremaut/Ludotheque/actions/workflows/apps.yml), *Run workflow*, branche `dev`, coche *Signer et envoyer aux stores*.
4. **iPhone** : l'app arrive dans *TestFlight*. Installe-la.
5. **Android** : télécharge `google-play` en bas de la page du workflow. Dans la Play Console, *Tester et publier*, *Tests*, *Tests internes*, dépose le fichier `.aab` et ajoute ton adresse dans l'onglet *Testeurs*.
6. Essaie trois choses sur chaque téléphone : scanner un code-barres, photographier une boîte, rouvrir l'app en mode avion.

## 6. Remplir les fiches

Tout est à recopier depuis [fiche.md](fiche.md) : textes, âge, confidentialité, note à l'examinateur. Les images sont dans [captures/](captures/).

- **Apple** : la page de l'app, puis *App Privacy* et le questionnaire d'âge.
- **Google** : *Fiche Play Store principale*, puis *Surveiller et améliorer*, *Règles et programmes*, *Contenu de l'application*.

## 7. Envoyer

- **Apple** : choisis la version de TestFlight dans *Build*, puis *Add for Review* et *Submit for Review*.
- **Google, compte d'organisation** : *Tester et publier*, *Production*.
- **Google, si des testeurs sont encore demandés** : *Tests fermés*, avec 12 testeurs inscrits pendant 14 jours d'affilée. Ensuite, *Tableau de bord*, *Demander à publier en production*.

---

# Pour les agents

**Mise à jour.** Augmenter `version` dans `package.json`, fusionner dans `dev`, relancer le workflow. Le numéro de fabrication augmente seul.

**Qui paie l'IA ?** Personne. Les apps utilisent celle du téléphone, celle que l'utilisateur branche, ou le moteur sans IA. La version web utilise l'offre gratuite de Cloudflare, plafonnée. Le service refuse les demandes d'IA des apps (`decisions/0001-ia-et-stores.md`).

**Signalements.** Dans Cloudflare : *Workers*, `ludotheque-lumo`, *Durable Objects*, *Data Studio*, table `signalements`. Google demande de s'en servir pour corriger l'app.
