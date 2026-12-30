# 0002 : un catalogue sous licence libre

**Date.** 2026-12-30
**Contexte.** L'app affichait des données et des jaquettes de Philibert et de BoardGameGeek sans leur accord. Les deux stores le refusent (Apple 5.2.2).
**Décision.**
- **Jeux** : Wikidata, licence CC0. 5 950 jeux embarqués dans l'app, donc cherchés sans réseau. `npm run catalogue` refait le fichier.
- **Codes-barres** : Wikidata, puis [Open Products Facts](https://world.openproductsfacts.org) (licence ODbL), interrogée par l'app au moment du scan. Les deux sont citées dans Réglages, « À propos ».
- **Images** : une vignette dessinée par nous selon le type de jeu, ou la photo de la personne. Aucune image n'est chargée chez un tiers.
- **Achat** : de simples liens de recherche. Rien n'est lu chez les marchands.
- **Valeur inconnue** : elle reste vide et l'app demande de la lire sur la boîte. L'éditeur n'est pas repris : Wikidata cite souvent celui d'un autre pays.

**Pourquoi.** C'est la seule base de jeux dont la licence permet tout usage. Écarté : UPCitemdb, dont les conditions réservent les données aux besoins internes du client ; l'accord écrit de Philibert et de BoardGameGeek, qui aurait suspendu la sortie à leur réponse.

**Ce que ça change, mesuré le 30/12/2026** sur l'ancien catalogue de 65 jeux :

| Recherche | Résultat |
|---|---|
| Par nom | 63 sur 65 trouvés |
| Fiche entièrement remplie (joueurs, durée, âge) | 27 sur 65 |
| Par titre lu sur la boîte | 55 sur 65 : le bon jeu est proposé en premier. 9 : à choisir dans une liste. La personne confirme toujours |
| Par code-barres | 8 sur 43 : 6 dans Wikidata, 2 dans Open Products Facts |

Le scan perd donc beaucoup. Quand un code est inconnu, on tape le nom et le code reste sur la fiche. Une collection déjà enregistrée n'est pas modifiée : ses anciennes images restent dans les données, mais ne sont plus affichées.
