# Design

## Contexte

L'état actuel de `scripts/simulateur/` :

- **Apprentissage** : `apprentissage.ts` (80 lignes) applique une stratégie (1+λ) sur les 25 poids de `ia.ts`.
  - Les variantes passent les unes après les autres par `headToHead`, avec les mêmes graines des deux côtés.
  - Le résultat est enregistré dans `poids-appris.json`, au format `{ weights, history, finalVsDefault, date }`.
- **IA** : `greedyAgent(GreedyOptions)` accepte déjà une règle de mulligan `mulliganRule` et une politique de Gig `gig`, qui passent sans conversion jusqu'aux fils de calcul.
  - Les réactions, dont les blocages, sont jugées par `bestReaction` avec les **mêmes** poids que les actions.
- **Calcul parallèle** : `Pool.run(tasks)` répartit les parties par lots entre les fils de calcul, un par cœur moins un.
- **Chargement des cartes** : `decks.ts > loadDefs` lit toutes les cartes de la base locale.
  - Il ne regarde ni `legality` ni `isActive`.
  - `etude.ts > legalCandidates` ne filtre que les cartes non codées (`UNSUPPORTED`) et la RAM.
- **Règles de construction de l'app** : `src/lib/deck-rules.ts` fournit `DECK_RULES`, `isLegal`, `analyzeDeck` et `deckToText`.
  - `loadCatalog()` de `src/lib/catalog.ts` renvoie les cartes actives en `CardDTO`, sans cache Next : on peut l'appeler depuis un script.

## Objectifs / Hors objectifs

**Objectifs :**
- Garder une seule source de vérité pour les règles de construction : `deck-rules.ts`.
- Garder un apprentissage reproductible : même graine, mêmes résultats.
- Rendre le travail parallèle par génération et non plus par variante.

**Hors objectifs :**
- Réseau de neurones et jeu contre soi-même sur l'arbre de jeu.
- Planification sur plusieurs tours.
- Modifier le moteur de jeu ou coder les cartes non prises en charge.
- Recherche du side pendant l'évolution : le side est calculé une seule fois, sur le deck gagnant, par `guide/side.ts`, qui existe déjà.

## Décisions

### 1. Génome de l'IA = `GreedyOptions` sérialisable
Le génome s'écrit `{ weights, reactionWeights, mulliganRule, gig }`. On ajoute seulement `reactionWeights` à `GreedyOptions` ; `bestReaction` l'utilise s'il est présent, sinon il prend `weights`.

Le génome passe ainsi tel quel aux fils de calcul, sans traduction. L'ancien format de fichier (poids seuls) se lit avec les politiques par défaut.

Alternative écartée : des têtes de politique séparées, par exemple un petit modèle linéaire pour le mulligan. C'est plus expressif, mais la règle par catégorie de main (5 catégories) suffit et reste lisible.

### 2. Population à élitisme, croisement uniforme, mutation gaussienne
Les paramètres par défaut :

| Paramètre | Valeur |
|---|---|
| Population | 12 |
| Élite conservée | 2 |
| Sélection | tournoi de 3 |
| Croisement | gène par gène |
| Mutation | `w + σ·(|w|+0,5)·N(0,1)` |

Détail des opérations :

- **Croisement** : chaque poids est pris chez un parent ou chez l'autre. Il en va de même pour la règle de mulligan, catégorie par catégorie, et pour la politique de Gig.
- **Mutation** : la formule est celle d'aujourd'hui, avec un `σ` qui décroît. Elle bascule aussi une catégorie de mulligan avec une probabilité de 0,1 et change la politique de Gig avec une probabilité de 0,05.
- **Poids d'échelle** : le premier poids est remis à 10 après chaque opération.

Alternative écartée : CMA-ES. Il est plus efficace sur des poids continus, mais il ne gère pas naturellement les gènes discrets (mulligan, Gig) et il ajouterait une bibliothèque.

### 3. Évaluation : panthéon et parties appariées, toutes en un appel au pool
Chaque individu joue contre le champion courant et contre les K derniers champions (K = 4).

- Pour chaque adversaire, il joue P paires, avec des decks tirés au hasard parmi les decks étudiés et le même tirage des deux côtés.
- Toutes les tâches de la génération forment **un seul** `pool.run`, puis on regroupe les résultats par individu grâce au champ `tag`.
- La note d'un individu est son taux de victoire moyen.
- Un enfant ne devient champion que s'il bat le champion courant à 52 % ou plus sur une revalidation de 2P paires neuves. C'est le garde-fou actuel, conservé contre le bruit.

### 4. Adoption à 55 % sur 2000 parties
Une fois les générations terminées, le champion affronte l'IA en place sur 1000 paires neuves.

- **Plus de 55 %** : il remplace `poids-appris.json` au nouveau format `{ weights, reactionWeights, mulliganRule, gig, history, vsPrevious, date }`.
- **Sinon** : il est écrit dans `ia-candidate.json`, à côté du fichier en place.

`learnedWeights()` devient `learnedAgent(): GreedyOptions`. Les études, les guides et la recherche le transmettent tel quel comme options d'agent.

### 5. Légalité : chargée dans `CardDef`, contrôlée par `analyzeDeck`
- `CardDef` gagne `playable: boolean`. Il vaut vrai si la carte est active, légale au sens de `isLegal` de `deck-rules.ts`, et absente de `UNSUPPORTED`.
- `legalCandidates` et toute génération de deck ne puisent que dans les cartes `playable`.
- Les Legends des trios doivent elles aussi être `playable`.

La construction de deck s'appuie sur deux vérifications :

- **Pendant l'évolution** : `recherche/regles.ts` fait une vérification rapide et une réparation. Celle-ci retire l'excédent d'exemplaires, complète jusqu'à 40 cartes avec des cartes permises et coupe au-delà de 50. Elle utilise les constantes de `DECK_RULES`, sans rien redéfinir.
- **Avant tout affichage** : chaque deck publié est vérifié avec `analyzeDeck` sur les `CardDTO` de `loadCatalog()`. Une anomalie arrête la publication : ce serait un bug.

La liste importable est produite par `deckToText`.

Les tests unitaires vérifient que 1000 decks générés, mutés et croisés sont valides pour `analyzeDeck`. Les cartes viennent de `tests/fixtures/catalog.json`.

### 6. Recherche en trois étapes, génome deck = trio + comptes
Le génome d'un deck est `{ legends: [a, b, c], counts: Record<code, 1..3> }`, avec 40 à 50 cartes.

1. **Criblage** de tous les trios permis : noms distincts, Legends `playable`, assez de cartes permises pour 40 cartes. Chaque trio reçoit deux decks initiaux, joués 2 fois contre chaque adversaire méta ; le meilleur des deux classe le trio et sert de graine.
   - Le deck initial est tiré parmi les cartes permises, pondéré par leur présence dans les decks méta et par une courbe de coût cible : un tirage uniforme donnerait des decks trop faibles pour classer les trios.
   - Une petite évolution par trio a été écartée : avec plusieurs milliers de trios, elle dépasserait le budget de calcul.
2. **Évolution** des N meilleurs trios (N = 8 par défaut).
   - Chaque trio forme un îlot (population 10, 10 générations, 6 parties par adversaire). Le croisement se fait carte par carte entre deux parents du même trio, suivi d'une réparation.
   - Mutations : échange d'une carte, ±1 exemplaire, ajout ou retrait (taille libre de 40 à 50).
   - Pas de migration entre îlots : chaque îlot a son propre trio, et une liste ne passe pas d'un trio à l'autre sans perdre sa RAM et ses couleurs.
3. **Validation** : les 3 meilleurs decks jouent 400 parties par adversaire sur des graines neuves. Le gagnant reçoit ensuite son side par `sideDeck`.

Adversaires : les représentants méta, plus un panthéon des 4 meilleurs decks de la recherche, mis à jour à chaque génération.

`--echelle` multiplie tous les volumes, comme dans le guide. `--trios N` règle le nombre de trios retenus.

Alternative écartée : une population unique où le trio est un gène. Changer de Legend casserait la RAM et les couleurs de presque toute la liste, et les îlots par trio convergent mieux.

### 7. Sortie et tableau de bord
`meilleur-deck --out <dossier>` écrit trois choses :

- `donnees/*.json`, un fichier par jeu de données : `trios`, `generations`, `meilleur_deck`, `liste_texte`, `matchups`, `side`, `finalistes`, `methode` ;
- `visuels.json` : Legends et cartes de la liste, avec leurs images ;
- `resume.json`.

Le format suit celui de `guide/donnees.ts` et `guide/visuels.ts` ; on réutilise `slug` et la copie d'images de `guide/visuels.ts`.

La skill `.claude/skills/meilleur-deck/SKILL.md` lance la commande, puis crée le tableau de bord (artifact de type tableau de bord) en suivant la marche de `guide-deck` :

- envoi des fichiers ;
- écriture des jeux de données et de la page ;
- contrôle `check`.

Le script ne peut pas publier lui-même un artifact : seul Claude y a accès. La publication est donc l'étape finale de la skill, sans action de l'utilisateur.

### 8. Découpage des fichiers
Les nouveaux fichiers :

- `apprentissage.ts` : population et adoption ;
- `genome-ia.ts` : croisement et mutation du génome, fonctions pures testées ;
- dossier `recherche/` :
  - `regles.ts` : vérification et réparation ;
  - `genome-deck.ts` : génération, croisement, mutation ;
  - `index.ts` : les trois étapes ;
  - `donnees.ts` : jeux de données et visuels.

Chaque fichier reste sous ~400 lignes. L'ancienne fonction `learnWeights` (1+λ) est supprimée, et `headToHead` est conservée.

## Risques / Compromis

- [Bruit statistique : avec 60 parties, ±6 points] → Parties appariées. La revalidation avant chaque changement de champion est conservée. Une validation finale à 400 parties par adversaire précède toute conclusion. Le tableau de bord affiche la marge d'erreur.
- [Suradaptation à l'IA elle-même ou au méta local] → Panthéon d'IA et panthéon de decks. Limite affichée dans l'onglet Méthode.
- [Durée : environ 3 h, mesurée à environ 200 parties par seconde] → `--echelle` pour un essai rapide, `--trios` pour réduire l'évolution. Le criblage affiche sa progression trio par trio.
- [Un trio fort qui dépend d'une carte non codée est invisible] → Limite assumée. Le tableau de bord liste les cartes exclues comme non codées.
- [Changement de l'IA en place : les guides publiés avant ne sont plus comparables] → Adoption seulement au-delà de 55 %. La date et le taux d'adoption sont enregistrés dans `poids-appris.json` et affichés dans la Méthode des guides.

## Plan de migration

L'ancien `poids-appris.json` reste lisible. On ne le remplace que par un `apprendre` qui atteint le seuil. Pour revenir en arrière, on restaure le fichier depuis Git.

## Questions ouvertes

- Les volumes par défaut (population, générations, parties) seront ajustés après le premier essai `--echelle 0.05`, pour tenir dans l'estimation de durée.
