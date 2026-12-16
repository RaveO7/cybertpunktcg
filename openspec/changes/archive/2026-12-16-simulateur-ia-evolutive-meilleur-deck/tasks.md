# Tâches

Aucun texte d'interface du site : pas de traduction. Pas de capture : aucune page du site n'est modifiée.

## 1. Cartes jouables

- [x] 1.1 Ajouter `playable` à `CardDef`.
  - Calcul dans `loadDefs` : carte active, `isLegal` de `deck-rules.ts`, absente de `UNSUPPORTED`.
  - Faire filtrer `legalCandidates` (optimisation et side des guides) sur `playable`.
  - Vérifié par un test unitaire : une carte « not-legal », inactive ou non codée n'est jamais candidate.

## 2. IA : génome complet

- [x] 2.1 Ajouter `reactionWeights` à `GreedyOptions`, utilisé par `bestReaction` (repli sur `weights`).
  - Vérifié par un test unitaire : deux IA qui ne diffèrent que par leurs poids de réaction choisissent un blocage différent sur une position construite.
- [x] 2.2 Créer `genome-ia.ts` : croisement gène par gène et mutation (poids, catégorie de mulligan, politique de Gig), premier poids remis à 10.
  - Vérifié par des tests unitaires : reproductibilité à graine égale, échelle conservée, gènes de l'enfant tous issus d'un parent.
- [x] 2.3 Remplacer `learnedWeights()` par `learnedAgent()` et brancher l'étude, le guide et la démo dessus.
  - Lecture de l'ancien et du nouveau format de `poids-appris.json`, validés par un schéma Zod.
  - Vérifié par un test unitaire sur les deux formats et par le typecheck.

## 3. IA : apprentissage par population

- [x] 3.1 Réécrire `apprentissage.ts`.
  - Population à élitisme, sélection par tournoi, panthéon de 4 champions.
  - Toutes les parties d'une génération en un seul `pool.run`.
  - Revalidation avant changement de champion.
  - Supprimer `learnWeights` (1+λ).
  - Vérifié par un test unitaire de la génération suivante (élites conservées, enfants issus de deux parents) avec un faux évaluateur, sans partie réelle.
- [x] 3.2 Adopter le champion : 1000 paires contre l'IA en place.
  - Au-delà de 55 % : écriture de `poids-appris.json` ; sinon `ia-candidate.json`, avec le taux dans les deux cas.
  - Vérifié par un test unitaire de la décision et par `npx tsx scripts/simulate-matchs.ts apprendre --gens 1 --echelle 0.02` (fichier candidat écrit, IA en place intacte).

## 4. Recherche : règles et génome de deck

- [x] 4.1 Créer `recherche/regles.ts` : trios permis (noms distincts, Legends jouables), cartes permises par trio (RAM, `playable`), vérification et réparation d'un deck (copies, 40 à 50 cartes).
  - Utilise les constantes de `DECK_RULES`.
  - Vérifié par des tests unitaires sur le catalogue de `tests/fixtures/catalog.json`.
- [x] 4.2 Créer `recherche/genome-deck.ts` : deck initial selon une courbe de coût cible, croisement carte par carte dans un trio, mutations (échange, ±1, ajout ou retrait), réparation.
  - Vérifié par un test unitaire : 1000 decks générés, mutés et croisés passent `analyzeDeck` sans anomalie.

## 5. Recherche : étapes et commande

- [x] 5.1 Créer `recherche/index.ts` : criblage de tous les trios, évolution des N meilleurs en îlots avec migration, panthéon de decks, validation finale des 3 meilleurs, side du gagnant par `sideDeck`.
  - Échelle réglable.
  - Vérifié par l'essai `--echelle 0.05` : toutes les étapes s'enchaînent.
- [x] 5.2 Créer `recherche/donnees.ts` : jeux de données (`trios`, `generations`, `meilleur_deck`, `liste_texte`, `matchups`, `side`, `finalistes`, `methode`), visuels et résumé.
  - Chaque deck publié est vérifié par `analyzeDeck` sur `loadCatalog()`, et sa liste est produite par `deckToText`.
  - Vérifié par un test unitaire de la construction des données et de la liste réimportée par `parseDeckText` (aucune ligne non reconnue).
- [x] 5.3 Ajouter la commande `meilleur-deck --out --echelle --trios` à `scripts/simulate-matchs.ts`.
  - Vérifié par `npx tsx scripts/simulate-matchs.ts meilleur-deck --echelle 0.05 --out <scratchpad>`, qui doit produire `donnees/`, `visuels.json` et `resume.json`.

## 6. Skill et tableau de bord

- [x] 6.1 Écrire `.claude/skills/meilleur-deck/SKILL.md` : lancement de la commande, puis création du tableau de bord.
  - Onglets : Trios, Évolution, Meilleur deck (liste importable), Matchups, Side, Méthode.
  - Mêmes étapes de publication et de contrôle `check` que `guide-deck`.
  - Vérifié en publiant le tableau de bord de l'essai `--echelle 0.05` : `check` passé.
- [x] 6.2 Mettre à jour la skill `guide-deck` (l'IA utilisée est l'IA complète, cartes jouables seulement) et la mémoire du projet.
  - Vérifié par relecture.


## Suite du cycle

- Relecture par l'agent `relecteur`, archivage du change, commit et livraison (niveau `aucun`).
- Une fois livré : `apprendre` à l'échelle réelle (≈ 1 h), puis `meilleur-deck` (≈ 3 h) et publication du tableau de bord.
