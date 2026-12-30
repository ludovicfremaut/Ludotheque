/**
 * Natures, genres et mécaniques de Wikidata, en français : ils servent au classement automatique (classify.ts).
 * Lu par scripts/catalogue.ts. Les genres trop vagues (« jeu de société ») n'y sont pas.
 */
export const CATEGORIES: Record<string, string> = {
  Q142714: 'Cartes', Q3177859: 'Cartes', Q122841050: 'Cartes', Q734698: 'Cartes à collectionner', Q15804899: 'Deckbuilding',
  Q1191150: 'Plis', Q115223631: 'Plis', Q56281803: 'Plis', Q510406: 'Tarot', Q2056928: 'Patience', Q7492302: 'Défausse', Q133310101: 'Collection',
  Q4931403: 'Guerre', Q1501543: 'Guerre', Q4927217: 'Guerre', Q1788845: 'Guerre', Q532716: 'Figurines', Q62570118: 'Figurines', Q5146062: 'Figurines',
  Q1509934: 'Enfants', Q1140363: 'Éducatif', Q60474521: 'Extension', Q107466928: 'Extension', Q28114062: 'Gamme',
  Q1515156: 'Dés', Q45089: 'Dés', Q60735876: 'Dés', Q1783817: 'Coopératif', Q1418321: 'Coopératif', Q105745137: 'Coopératif', Q125881146: 'Semi-coopératif', Q125881154: 'Semi-coopératif',
  Q1272194: 'Tuiles', Q573573: 'Abstrait', Q12811949: 'Abstrait', Q18703581: 'Abstrait', Q267989: 'Mancala', Q5161688: 'Abstrait', Q10924689: 'Abstrait',
  Q19618360: 'Contrôle de zone', Q839864: 'Ambiance', Q17351672: 'Ambiance', Q14947863: 'Ambiance', Q1150710: 'Stratégie', Q788553: 'Stratégie', Q21608615: 'Économie',
  Q1368898: 'Adresse', Q4686556: 'Aventure', Q1265717: 'Aventure', Q132311: 'Fantastique', Q24925: 'Science-fiction', Q16575965: 'Horreur',
  Q85801811: 'Rôles cachés', Q186424: 'Enquête', Q112966988: 'Enquête', Q1182245: 'Déduction', Q484284: 'Déduction', Q2594402: 'Devinettes', Q2144077: 'Mime',
  Q1643932: 'Jeu de rôle', Q160738: 'Jeu de rôle', Q7620492: 'Narratif', Q642946: 'Narratif', Q48997832: 'Legacy',
  Q125395907: 'Draft', Q133538823: 'Enchères', Q112972683: 'Enchères', Q202875: 'Négociation', Q60982112: 'Placement d’ouvriers', Q125395914: 'Construction de moteur', Q70720440: 'Gestion', Q111364516: 'Gestion',
  Q106869518: 'Mémoire', Q7858742: 'Duel', Q15220419: 'Mots', Q6533560: 'Mots', Q10499647: 'Quiz', Q274079: 'Quiz', Q104714331: 'Bluff',
  Q1099522: 'Course', Q17144589: 'Trains', Q5188437: 'Parcours', Q1548611: 'Parcours', Q3590573: 'Hasard', Q2347716: 'Papier et crayon', Q56239101: 'Rapidité', Q41595400: 'Réflexion', Q66152389: 'Histoire', Q13698: 'Casse-tête',
};
