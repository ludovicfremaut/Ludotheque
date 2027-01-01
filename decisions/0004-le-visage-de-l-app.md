# 0004 : l'app ressemble à une étagère de boîtes de jeux

**Date.** 2027-01-01
**Contexte.** L'ancienne apparence (fond nuit, violet, dégradés, cartes arrondies, emojis) allait à n'importe quel produit.
**Décision.** Des boîtes vues par la tranche, empilées et rangées debout sur des planches, sous un couvercle jaune. Plus la boîte est épaisse, plus la partie est longue. Le détail est dans `DESIGN.md`.

| Piste | Pourquoi |
|---|---|
| **L'étagère de boîtes** | **Retenue** : c'est l'objet que l'app range, et il porte une information utile, la durée |
| La table de jeu la nuit | Ancienne idée : sombre, décorative, sans lien avec ce que fait l'app |

**Conséquences.** Le nom et Gobelune restent. Les polices sont libres (OFL), les icônes viennent de Lucide (ISC). Les adresses `/stats`, `/plus` et `/lumo` mènent encore à une page. La collection enregistrée ne change pas.
**Contrôle.** `npm run check:ecrans`, à chaque PR.
