## 1. Préparation et découpage

- [x] 1.1 Découper `etude.ts` en `etude/{matchups,cartes,optimisation,index}.ts`, sans changer son comportement. Vérification : `npx vitest run tests/unit/simulateur-*.test.ts` vert, et `etude --echelle 0.02` donne les mêmes chiffres qu'avant, à graine égale.
- [x] 1.2 Sortir la partie « par adversaire » de `guide/analyses.ts` dans `guide/adversaires.ts`. Vérification : tests du guide verts, typecheck.

## 2. Information cachée

- [x] 2.1 Écrire les tests de `information.ts`. Ils couvrent :
  - les cartes publiques conservées ;
  - la main et le deck adverses tirés de la liste connue, moins les cartes vues ;
  - en liste inconnue, seuls les decks méta compatibles avec les Legends révélées ;
  - le repli sur les couleurs vues ;
  - les Legends face cachée remplacées par des Legends non révélées ;
  - le nombre de cartes conservé ;
  - la reproductibilité.

  Vérification : les tests échouent d'abord.
- [x] 2.2 Implémenter `echantillonner` dans `information.ts` et l'utiliser à la place de `determinize` dans `ia.ts`. L'agent rapide reçoit une `Knowledge` et les `priors`. Vérification : tests 2.1 verts, plus le test « décision identique si la main adverse change ».
- [x] 2.3 Transmettre les decks méta (`priors`) aux fils de calcul par `workerData`. Les parties isolées utilisent une connaissance `inconnue`. Vérification : test de `playGame` avec une connaissance donnée ; `demo` tourne.

## 3. Matchs Bo3

- [x] 3.1 Écrire les tests de `match-bo3.ts` :
  - arrêt à 2 victoires ;
  - le perdant commence ;
  - match nul à 0,5 ;
  - connaissance `inconnue` en partie 1, puis `connue` avec la liste de la partie 1, avant side ;
  - plan de side appliqué en parties 2 et 3 seulement, et selon le trio adverse ;
  - reproductibilité.

  Vérification : les tests échouent d'abord.
- [x] 3.2 Implémenter `playMatch`, l'union de tâches `partie | bo3`, `Pool.runMatches` et les aides de taux de `resultats.ts`. Vérification : tests 3.1 verts.
- [x] 3.3 Convertir le résultat de `sideDeck` en `SidePlan` par trio. Vérification : test unitaire de la conversion.
- [x] 3.4 Passer en Bo3 :
  - les matchups des études ;
  - le guide : versions, étude de jeu, validation du side avec le plan appliqué ;
  - le criblage, l'évolution et la validation de la recherche ;
  - l'évaluation de l'apprentissage reste en parties appariées.

  Ajouter `matchs`, `partie_1` et `parties_2_3` aux jeux de données. Vérification : `guide --mode rapide` et `meilleur-deck --mode rapide` tournent jusqu'au bout, et les colonnes sont présentes dans `donnees/*.json`.

## 4. Agents sérialisables et modes

- [x] 4.1 Ajouter `AgentSpec` (`rapide | forte`) et `agents.ts` (spec vers `Agent`, cache des réseaux par fil), puis remplacer `GreedyOptions` dans `Task` et chez ses consommateurs. Vérification : typecheck, tests du simulateur verts.
- [x] 4.2 Ajouter `modes.ts` (table du design, durées estimées) et `--mode` à `guide`, `meilleur-deck` et `entrainer`. Une commande lancée sans mode affiche la table et s'arrête. `--echelle` et `--trios` remplacent les valeurs du mode. Les deux IA (rapide et publiée) sont choisies dans `simulate-matchs.ts`. Vérification : test unitaire de la résolution de mode, plus un lancement sans `--mode`.

## 5. IA forte, étape 1 : ISMCTS

- [x] 5.1 Écrire les tests de `mcts/` :
  - une itération par action donne le choix de l'IA rapide ;
  - une position construite où un enchaînement de deux actions gagne le tour, avec une première action qui fait baisser l'évaluation immédiate : l'IA forte le trouve, l'IA rapide non ;
  - la décision ne dépend pas de la main adverse réelle ;
  - la décision est reproductible.

  Vérification : les tests échouent d'abord.
- [x] 5.2 Implémenter `mcts/arbre.ts` et `mcts/agent.ts` : PUCT avec disponibilité, clés d'action stables, feuilles `σ(éval/T)`, choix par visites, température et Dirichlet en option. Exporter `lookaheadAgent`. Vérification : tests 5.1 verts.
- [x] 5.3 Calibrer T : régression logistique du résultat final sur l'évaluation, sur des parties de l'IA rapide. Mesurer le coût par décision et le nombre de parties par seconde pour 50, 100, 200 et 400 simulations. Noter les mesures dans `design.md`. Vérification : sortie de la mesure.
- [x] 5.4 Ajouter la commande `duel` et `entrainer --etape mcts`, avec l'adoption à plus de 55 % sur 2000 parties, l'écriture de `ia-forte.json` ou du candidat, et le gitignore des fichiers candidats. Vérification : test unitaire de la règle d'adoption, et `duel` court (20 parties) lancé.

## 6. IA forte, étape 2 : réseaux

- [x] 6.1 Écrire les tests de l'encodage `reseau/encodage.ts` :
  - même encodage si seule la main ou le deck adverse change ;
  - un code inconnu est ignoré ;
  - dimensions conformes au vocabulaire ;
  - encodage des actions.

  Puis l'implémenter. Vérification : tests verts.
- [x] 6.2 Créer l'environnement `scripts/simulateur/reseau/.venv` (PyTorch CUDA 12.8, gitignore) et vérifier que le GPU est vu. Écrire `reseau/entrainer.py` (PyTorch, CPU ou GPU, sortie `modele.json`) et `requirements.txt`. Ajouter une option qui génère un petit modèle de test et ses sorties attendues dans `tests/fixtures/reseau-parite.json`. Vérification : le script tourne sur un petit jeu d'échantillons.
- [x] 6.3 Implémenter l'inférence `reseau/modele.ts`. Vérification :
  - test de parité avec PyTorch (écart < 1e-4) sur la fixture ;
  - mesure de < 50 µs par position.
- [x] 6.4 Brancher le réseau dans l'IA forte : valeur aux feuilles, politique en prior, réactions et dé de Gig évalués par la valeur ; le tour adverse est toujours joué avant d'évaluer (voir design). Vérification : test « réseau absent : évaluation linéaire, sans erreur » et test de l'agent avec le modèle de fixture.
- [x] 6.5 Implémenter la boucle `reseau/autojeu.ts` et `entrainer --etape reseau` :
  - échantillons écrits au fil des lots ;
  - fenêtre glissante ;
  - entraînement Python ;
  - évaluation à plus de 55 % contre le meilleur courant ;
  - `etat.json` et reprise ;
  - adoption finale.

  Vérification : test unitaire de la reprise et de la décision de remplacement, puis `entrainer --etape reseau --mode rapide --echelle 0.01 --parties 20` de bout en bout, puis relancé (reprise).

## 7. Skills et documentation

- [x] 7.1 Mettre à jour la skill `guide-deck` :
  - question du mode ;
  - matchs Bo3 et nouvelles colonnes à afficher ;
  - IA utilisée par étape ;
  - limites dans la Méthode : liste adverse déduite en partie 1, déterminisation.

  Vérification : relecture du fichier.
- [x] 7.2 Mettre à jour la skill `meilleur-deck` de la même façon. Vérification : relecture du fichier.
- [x] 7.3 Créer la skill `entrainer-ia` :
  - question du mode ;
  - étape 1, puis étape 2 ;
  - vérification de PyTorch ;
  - lancement en arrière-plan et reprise ;
  - livraison de `ia-forte.json` et de `modele.json` s'ils sont adoptés.

  Vérification : relecture du fichier.
- [x] 7.4 Mettre à jour l'en-tête d'usage de `simulate-matchs.ts`. Vérification : relecture.

## 8. Vérification finale

- [x] 8.1 Essais bout en bout en mode rapide : `guide`, `meilleur-deck`, `entrainer --etape mcts` avec un petit `--parties`, puis `duel`. Vérification : sorties sans erreur, et jeux de données Bo3 présents.
- [x] 8.2 Hooks de vérification verts : typecheck, lint, Vitest.
