# Conformité aux règles des stores

Pages officielles relues les 29 et 30/12/2026. Règles d'Apple dans leur version du 16/10/2026, règlement de Google Play en vigueur depuis le 09/12/2026. Version contrôlée : 2.2.0. La 3.0.0 change l'apparence, pas les données ni les services.

**OK** : fait et vérifié. **Sans objet** : l'app n'est pas concernée. **Éditeur** : un geste réservé au titulaire des comptes, décrit dans [PUBLIER.md](PUBLIER.md).

| Exigence | Apple | Google Play | État | Preuve |
|---|---|---|---|---|
| App finie, sans texte provisoire ni accès manquant | [2.1](https://developer.apple.com/app-store/review/guidelines/#app-completeness) | [fiche exacte](https://support.google.com/googleplay/android-developer/answer/9898842) | OK | Aucun compte. Démonstration en un geste. `scripts/app-check.js` parcourt les écrans principaux des deux apps, `npm run check:web` les ouvre tous |
| Nom de 30 caractères au plus, sans marque ni prix | 2.3.7 | [métadonnées](https://support.google.com/googleplay/android-developer/answer/9898842) | OK | « Ludothèque Gobelune », 19 caractères ([décision 0003](../decisions/0003-nom-du-compagnon.md)) |
| Le nom n'est pas une marque déposée | 5.2.1 | propriété intellectuelle | Éditeur | Registres illisibles depuis nos outils, étape 2 |
| Plus qu'un site emballé | 4.2 | [spam](https://support.google.com/googleplay/android-developer/answer/9899034) | OK | Marche sans réseau, lit les boîtes et utilise l'IA sur le téléphone. `scripts/app-check-offline.js` en mode avion |
| Différente de ce qui existe | 4.3 (b) | contenu répétitif | OK | Tirage en plusieurs modes, tournoi, compagnon sans abonnement (`PRODUIT.md`) |
| Pas un simple relais d'affiliation | 4.2.2 | [spam](https://support.google.com/googleplay/android-developer/answer/9899034) | OK | Liens d'achat simples, non rémunérés |
| Fonction ou abonnement numérique | 3.1.1 | facturation Google Play | Sans objet | Aucun achat dans l'app. Les liens mènent à des jeux en boîte |
| Un compte se supprime | 5.1.1 (v) | [suppression](https://support.google.com/googleplay/android-developer/answer/13327111) | Sans objet | Aucun compte. « Tout effacer » dans Réglages |
| Politique de confidentialité, dans la fiche et dans l'app | 5.1.1 (i) | données utilisateur | OK | Lien dans Réglages, page `public/confidentialite.html` |
| Questionnaire sur les données | confidentialité de l'app | [sécurité des données](https://support.google.com/googleplay/android-developer/answer/10787469) | OK | Réponses à recopier dans [fiche.md](fiche.md), `PrivacyInfo.xcprivacy` pour Apple |
| Donnée envoyée à un tiers ou à une IA : dite, et acceptée avant | 5.1.2 (i) | données utilisateur | OK | L'IA du téléphone reste sur l'appareil. « Ma propre IA » nomme le service et demande l'accord. Le scan annonce l'appel à Open Products Facts |
| Contenu pris à un autre service | 5.2.2 | propriété intellectuelle | OK | Wikidata (CC0) et Open Products Facts (ODbL), citées dans l'app. Aucune image de tiers ([décision 0002](../decisions/0002-catalogue-libre.md)). `npm run check:web` échoue si un autre serveur est appelé |
| Contenu produit par une IA | 1.2 | [contenu généré par IA](https://support.google.com/googleplay/android-developer/answer/13985936) | OK | Bouton « Signaler » sous chaque réponse d'IA, sujet limité aux jeux de société |
| Images de la fiche faites par une IA | | [déclaration](https://support.google.com/googleplay/android-developer/answer/17262077) | Sans objet | Vraies captures de l'app, icône et vignettes dessinées en SVG |
| Textes ou photos entre utilisateurs | 1.2 | contenu des utilisateurs | Sans objet | Rien n'est partagé entre utilisateurs |
| Connexion par Google, Facebook ou autre | 4.8 | | Sans objet | Aucune connexion |
| Enfants | 1.3 | public visé | OK | Public déclaré : 13 ans et plus, catégorie Enfants non demandée |
| Système visé | [SDK iOS 26 depuis le 28/04/2026, iOS 27 en avril 2027](https://developer.apple.com/app-store/submitting/) | [Android 16, API 36](https://support.google.com/googleplay/android-developer/answer/11926878) | OK | Mac de GitHub sous macOS 26, iOS 16 au minimum. Android API 37 (`android/variables.gradle`) |
| Mémoire en pages de 16 Ko | | exigée | OK | Contrôle à chaque fabrication (`apps.yml`) |
| Questionnaire d'âge | [à remplir](https://developer.apple.com/app-store/submitting/) | classification du contenu | Éditeur | Réponses dans [fiche.md](fiche.md) |
| 12 testeurs pendant 14 jours d'affilée | | [compte personnel créé après le 13/11/2023](https://support.google.com/googleplay/android-developer/answer/14151465) | Éditeur | Ne vise que les comptes personnels. Passage en organisation à confirmer par Google : étape 1 de [PUBLIER.md](PUBLIER.md) |
| Vendeur professionnel en Europe | [déclaration](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements/) | [avant le 01/02/2027](https://support.google.com/googleplay/android-developer/answer/17594752) | Éditeur | Adresse, téléphone et mail affichés sur la fiche |

**Limites de ce contrôle.** Les apps sont essayées dans un émulateur et un simulateur, pas encore sur un vrai téléphone : c'est l'étape 5 de [PUBLIER.md](PUBLIER.md). Apple demande un essai sur appareil (2.1).
