# Ludothèque

Règles communes : dépôt privé `ludovicfremaut/direction` (`regles/`, `agents/`). Elles priment. Ici, `regles/apps.md` compte le plus.

- État et prochaine action : `REPRISE.md`
- Apparence : `DESIGN.md`
- Produit : `PRODUIT.md` · Marketing : `MARKETING.md` · Stack : `STACK.md` · Tests : `TEST.md` · Choix : `decisions/`
- Stores : `stores/PUBLIER.md`, `stores/fiche.md`, `stores/conformite.md`

**Dépôt public.** Rien de privé ici : ni stratégie, ni montant envisagé, ni nom de personne. Cela va dans `direction`.

**Branches.** On part de `dev`, la PR vise `dev`. Une fusion sur `dev` met la version web en ligne, et déploie le service si `worker/` a changé. Jamais de push direct.

**À ne pas casser.**
- La collection de l'utilisateur, enregistrée sur son appareil : toute mise à jour doit la rouvrir intacte.
- Les apps des stores n'utilisent jamais l'IA payée ou plafonnée de l'éditeur.
- Aucune donnée ni image d'un tiers sans licence qui le permet (`decisions/0002-catalogue-libre.md`). `npm run check:web` échoue si l'app appelle un autre serveur.
- Pas de défilement latéral : `src/ui/paging.tsx` pour toute longue liste.
- Un jeu de base, une édition et une extension sont trois produits différents : dans le doute, on fait choisir.

**Commandes.** `npm ci`, `npm run dev`, `npm test`, `npm run build`, `npm run check:ecrans`, `npm run check:web`. Le reste est dans `TEST.md`.
