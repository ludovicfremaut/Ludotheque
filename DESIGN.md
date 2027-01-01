# Ludothèque : design

Seule référence pour l'apparence. Une couleur absente d'ici n'entre pas dans le code. Les valeurs sont en tête de `src/styles/app.css`.

**D'où ça vient.** D'une étagère de jeux, vue de chez soi : on ne voit pas les couvercles, on voit les **tranches** des boîtes, empilées ou debout, avec leur nom et leurs pictogrammes. L'app dessine chaque jeu comme une boîte en carton imprimé, posée sur une planche.
**Ce qu'on reconnaît sans le logo.** La pile de boîtes de couleur sur un fond jaune. **Plus la partie est longue, plus la boîte est épaisse** : la pile se lit avant les mots.

| Rôle | Couleur | Sur quel fond, et contraste |
|---|---|---|
| Couvercle : le haut de chaque page, la scène de l'accueil | jaune `#F6C21C` | encre dessus, 10,7 |
| Fond | carton gris `#E7E6E1` | encre dessus, 13,9 |
| Feuille : formulaires, listes | blanc `#FFFFFF` | encre dessus, 17,4 |
| Texte | encre `#1B1A17` ; second plan `#57544C` | 6 au moins sur le carton |
| Action : un seul bouton principal par écran ; l'endroit où l'on est dans le menu | rouge pion `#C12D1A` | blanc dessus, 5,9 |
| Planche, sous chaque rangée | bouleau `#D9A766`, chant `#B07F3F` | décor, sans texte |
| Gobelune, et ce qui a réussi | vert `#1F6B45` | blanc dessus, 6,4 |
| Boîtes | rouge, bleu `#1D5A9E`, vert, orange `#EC7F2C`, blanc cassé `#FBF8EF`, encre, bordeaux `#7C1F33`, canard `#0E6B73` | encre sur l'orange et le blanc, blanc sur les autres |

La couleur d'une boîte vient du nom du jeu : elle ne change jamais. Aucun jaune parmi les boîtes : il est réservé au couvercle.

**Polices.** Servies par l'app, licence OFL.
- **Londrina Solid**, pour les titres et les noms sur les boîtes : des lettres qui semblent découpées au cutter dans du carton, et assez étroites pour qu'un long nom tienne sur une tranche.
- **Atkinson Hyperlegible Next**, pour le reste : dessinée pour ne confondre ni 1, l et I, ni 0 et O. On lit des nombres de joueurs, des durées et des codes-barres, souvent le soir, le téléphone posé sur la table.

**Icônes.** Un seul trait, 2,25 sur une grille de 24 : [Lucide](https://lucide.dev), licence ISC (`src/ui/Icon.tsx`). Les dessins des boîtes et Gobelune sont faits pour l'app. Jamais d'emoji.

**Mise en page.**
- **390** : une colonne. La question, les deux réglages, le bouton, puis la pile, dans le premier écran. Menu en bas.
- **820** : menu à gauche, étroit. La question à côté de la pile. Les réglages au-dessus des résultats.
- **1440** : menu à gauche. Les réglages restent à gauche des résultats ; la fiche met la boîte à côté de ses informations. Le contenu va jusqu'à 1 320 pixels.

**Ce que dit une boîte.** Les mêmes dessins partout, et chacun porte une information :
- couchée : son épaisseur est la durée (sauf dans le tirage, où les boîtes défilent à hauteur égale) ; dans « Ce soir on joue », plus elle avance, mieux elle convient ;
- debout : l'étagère de la personne. Prêtée, il reste sa place vide en pointillé, au nom de qui l'a ;
- de face : sa fiche. Dans le formulaire, elle se dessine pendant qu'on tape ;
- en petit : une boîte par jeu dans les barres des statistiques, une par partie dans les mois.

**Les joueurs sont des pions** de bois, une couleur par prénom : premier joueur, emprunteur, gagnant.

**Ce que chaque page a de Ludothèque.** Ajouter : la place en pointillés qui attend la prochaine boîte, à côté des dernières arrivées. Envies : une boîte en pointillés à la fin, qui demande la suivante. Prêts : la place vide entre ses voisines, au nom de celui qui a le jeu. Tournoi : les boîtes montrées sont celles qui jouent. Réglages : un pion par joueur, et l'étagère de ce qu'il y a à sauvegarder. Assistance et Confidentialité : le sommaire est une pile de boîtes, une par question, et Gobelune est assise dessus. Deux joueurs connus n'ont pas la même couleur de pion, jusqu'à sept.

**Le menu** est une piste de jeu : des cases reliées par un trait, la case rouge est celle où l'on est. Ses entrées, les mêmes aux trois largeurs : Accueil, Collection, Tirage au sort, Ce soir on joue, Gobelune, Ajouter un jeu, Liste d'envies, Prêts, Statistiques, Réglages. Au téléphone : Accueil, Collection, Tirage au sort et Gobelune restent visibles ; les autres s'ouvrent par le bouton « Plus ».

**Formes et mouvement.**
- Aplats francs, angles à peine arrondis (4 à 8 pixels), comme un carton découpé. Un trait sombre sépare le couvercle de la boîte.
- Une boîte désignée sort de la pile, le dé roule, les boîtes défilent. Rien d'autre ne bouge, et rien si l'appareil demande moins d'animations.
- Jamais : dégradé, halo, verre dépoli, ombre portée, gros contour noir, carte dans une carte.

**Permis ici.** Rien.

**Les pages.** L'adresse suit `#`. Une ancienne adresse mène à la nouvelle (`/stats`, `/lumo`, `/plus`).

| Adresse | Nom : lien, titre, onglet | La phrase | Le bouton principal |
|---|---|---|---|
| `/` | Accueil, titré « On joue à quoi ce soir ? » | Dites combien vous êtes et le temps que vous avez : les jeux qui conviennent montent sur la pile. | Lancer le dé |
| `/collection` | Collection | Tous vos jeux. Cherchez un nom ou filtrez, puis touchez une boîte pour ouvrir sa fiche. | Ajouter un jeu |
| `/jeu/azul` | Le nom du jeu | Sa fiche : ce qu'il faut pour y jouer, vos parties, et à qui il est prêté. | Noter une partie |
| `/tirage` | Tirage au sort | Réglez la soirée, puis lancez : le dé choisit un jeu parmi ceux qui conviennent. | Lancer le tirage |
| `/tirage?avec=tournoi`, `/tirage?avec=premier` | Tirage au sort, onglets Tournoi et Qui commence ? | Vos jeux s'affrontent deux par deux, ou l'app désigne le premier joueur. | Lancer le tournoi, Désigner le premier joueur |
| `/ce-soir` | Ce soir on joue | Décrivez la soirée : vos jeux sont classés du plus au moins adapté, avec la raison. | La première boîte |
| `/compagnon` | Gobelune | Demandez un conseil à Gobelune, votre compagnon de table, ou découvrez un jeu que vous n'avez pas. | Envoyer |
| `/ajouter` | Ajouter un jeu | Tapez un nom, scannez le code-barres, photographiez la boîte ou importez un fichier. | Selon la façon choisie |
| `/envies` | Liste d'envies | Les jeux que vous voulez ou que vous attendez. Ouvrez-en un pour dire que vous l'avez. | Trouver une idée |
| `/prets` | Prêts | Qui a emprunté quoi, et depuis quand. Touchez « Rendu » quand la boîte revient. | Rendu |
| `/statistiques` | Statistiques | Ce que vous jouez vraiment : vos parties par mois, vos champions, et les boîtes sans partie notée. | |
| `/reglages` | Réglages | Votre prénom, l'IA de Gobelune, et la copie de sécurité de votre collection. | |

**Captures de référence.** `docs/captures/`, une par page et par largeur.
