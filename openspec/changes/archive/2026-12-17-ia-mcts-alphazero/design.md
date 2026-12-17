# Design

## Contexte

État actuel de `scripts/simulateur/` :

- **Boucle de partie** (`engine.ts > runGame`) : elle avance pas à pas avec `legalActions` puis `applyAction`.
  - Les réactions (blocages), le dé de Gig et le mulligan passent par des rappels de l'agent, appelés au milieu de `applyAction` ou de `startTurn`.
  - `cloneGame` copie une position en ~20 µs.
- **IA rapide** (`ia.ts > greedyAgent`) : pour chaque action, elle joue une copie, puis l'évalue par une somme pondérée de 25 caractéristiques.
  - Les réactions adverses sont anticipées sur un niveau.
  - `determinize` remélange la main et le deck adverses ensemble, ainsi que sa propre pioche.
  - Elle connaît donc la liste adverse exacte et l'identité des Legends face cachée.
- **Mesure** (single-thread, 18 archétypes méta) : 128 ms par partie et 13 tours en moyenne. Cela donne ~150 parties/s sur 19 fils de calcul.
- **Calcul parallèle** : `Pool.run(tasks)` reçoit des `Task` dont les agents sont des `GreedyOptions` sérialisables, et rend un `GameRecord` par tâche, dans l'ordre.
  - Les consommateurs (`etude.ts`, `guide/*`, `recherche/*`, `apprentissage.ts`) découpent les résultats par index ou par `tag`.
- **Side** : `guide/side.ts > sideDeck` calcule un side de 7 cartes et un plan d'échanges par archétype méta. Ce plan n'est appliqué qu'à des parties isolées.
- **Taille des fichiers** : `etude.ts` fait 500 lignes et `guide/analyses.ts` 420 lignes. On les découpe avant d'y ajouter du code.
- **Machine** : 20 cœurs, Python 3.12 avec `torch 2.12.0+cpu` déjà installé, et un GPU RTX 5070 portable. Le PyTorch installé ne voit pas ce GPU.

## Objectifs / Hors objectifs

**Objectifs :**
- Une IA forte qui planifie le tour entier sans voir l'information cachée, puis améliorée par réseaux en auto-jeu.
- Des matchs Bo3 réalistes : liste inconnue en partie 1, connue ensuite, side entre les parties.
- Des durées de calcul choisies par l'utilisateur (modes), avec l'IA forte réservée aux résultats publiés.
- Garder la reproductibilité : même graine, mêmes résultats.

**Hors objectifs :**
- Raisonnement de théorie des jeux sur l'information cachée : stratégies mixtes, bluff, ReBeL ou CFR. La recherche par échantillonnage (déterminisation) suffit à ce stade.
- Un side pour les decks méta adverses : seuls les decks étudiés ont un plan.
- Faire jouer le réseau sur le GPU pendant l'auto-jeu : la recherche évalue une position à la fois dans 19 fils Node, ce qui ne profite pas d'un GPU.
- Modifier le moteur de jeu ou coder les cartes non prises en charge.

## Décisions

### 1. Agent sérialisable : union `rapide | forte`
Les tâches portent un `AgentSpec` :

```ts
type AgentSpec =
  | { niveau: "rapide"; ia: GreedyOptions }
  | { niveau: "forte"; ia: GreedyOptions; mcts: MctsOptions; reseau: string | null };
```

- `ia` est le génome de l'IA rapide. L'IA forte s'en sert pour le mulligan, et pour l'évaluation tant qu'il n'y a pas de réseau.
- `reseau` est le chemin du fichier de poids. Chaque fil de calcul charge un réseau une seule fois, puis le garde en cache par chemin.
- Le choix « quelle IA pour quelle étape » se fait une seule fois, dans `simulate-matchs.ts`. Il produit `{ rapide: AgentSpec, publiee: AgentSpec }`, que l'on transmet aux études, au guide et à la recherche.

Alternative écartée : des champs optionnels ajoutés à `GreedyOptions`. Ce serait un état ambigu, et la règle du projet demande une union discriminée.

### 2. Modèle d'information : la connaissance appartient à l'agent, pas à l'état
`playGame` reçoit, pour chaque siège, une connaissance de l'adversaire :

```ts
type Knowledge = { kind: "inconnue" } | { kind: "connue"; liste: DeckList };
```

Les decks méta (`priors`) arrivent dans les fils de calcul par `workerData`. On prend tous les decks méta de la base, pas seulement les représentants : un adversaire « presque pareil » à un deck connu sera reconnu.

Une nouvelle fonction `echantillonner(g, p, knowledge, priors, rng)` remplace `determinize`. Elle sert aux deux IA :

1. Elle relève les cartes adverses **publiques** : terrain, Gear, défausse, Legends face visible, en jeu ou retirées.
2. Elle choisit la liste supposée de l'adversaire :
   - **connue** : la liste donnée ;
   - **inconnue** : un deck méta tiré au sort. Il doit contenir les Legends révélées. Le tirage est pondéré par ses apparitions et par la part des cartes vues qu'il contient ; un deck qui n'en contient aucune est écarté s'il en existe un meilleur ;
   - **sans deck compatible** : une liste générique, faite des cartes `playable` des couleurs vues, ou de toutes les couleurs si rien n'est vu.
3. Elle retire les cartes vues de cette liste (différence de multiensembles), mélange le reste et le distribue :
   - autant de cartes en main et en deck que l'adversaire en a vraiment ;
   - si le reste ne suffit pas, le complément est tiré avec remise dans la liste.
4. Elle remplace les Legends adverses face cachée par des Legends de la liste supposée non encore révélées, tirées au sort. Sans liste, elles viennent des Legends des couleurs vues.
5. Elle remélange sa propre pioche : le joueur en connaît le contenu, pas l'ordre.

Une partie isolée (`format: "partie"`, par exemple l'étude des mains ou l'apprentissage) se joue avec une connaissance `inconnue`.

Alternative écartée : ranger la connaissance dans `GameState`. Elle serait copiée à chaque `cloneGame` et visible du moteur, alors qu'elle ne concerne que la décision.

### 3. Match Bo3 : `match-bo3.ts`
```ts
playMatch(defs, decks, plans: [SidePlan | null, SidePlan | null], seed, agents, priors)
  → { winner: 0 | 1 | -1, games: GameRecord[] }
```

- **Graines** : la graine de la partie k vient de `mulberry32(seed)`.
- **Premier joueur** : en partie 1, il vient de `task.first`, ou est tiré au sort. Ensuite, le perdant commence ; après une partie nulle, c'est l'autre que le précédent premier joueur.
- **Connaissance** : `inconnue` en partie 1. En parties 2 et 3, chaque siège reçoit `connue` avec la liste de base de l'adversaire en partie 1 (avant side).
- **Side** : `SidePlan = Record<cléTrio, { entrees: string[]; sorties: string[] }>`. La clé est le trio de Legends trié de l'adversaire. Le plan est appliqué aux parties 2 et 3 si une entrée existe pour ce trio. `sideDeck` renvoie déjà ces plans ; on les convertit sans les recalculer.
- **Tâches** : `Task` devient une union, `{ format: "partie" … } | { format: "bo3"; plans … }`.
- **Pool** : il expose deux méthodes, et l'ordre des résultats reste celui des tâches :
  - `run(tasks)`, qui rend un `GameRecord` par partie ;
  - `runMatches(tasks)`, qui rend un `MatchRecord` par match.
- **Taux** : deux aides partagées, dans `resultats.ts`.
  - `tauxMatchs(ms)` donne la part de matchs gagnés.
  - `tauxParties(ms, filtre)` donne la part de parties gagnées : toutes, partie 1 seulement, ou parties 2 et 3. Les analyses par partie (cartes, tours, Go Solo…) passent par `ms.flatMap((m) => m.games)`.
- **Note des étapes de volume** : criblage, évolution, optimisation et tri du side gardent pour note le taux par partie de leurs Bo3. Un match donne 2 à 3 parties, et noter par partie mesure plus finement à volume égal. Les volumes restent comptés en parties, en convertissant à 2,5 parties par match : les durées de ces étapes ne changent pas.

Hypothèse à confirmer : le perdant commence la partie suivante. La règle officielle n'est pas codée dans le dépôt.

### 4. IA forte, étape 1 : ISMCTS « boucle ouverte » sur le tour
Fichiers `mcts/arbre.ts` (nœuds, sélection) et `mcts/agent.ts`.

**Arbre et itérations**
- L'arbre porte sur **les actions du joueur pendant son tour**, jusqu'à `end`.
- Chaque itération tire un nouvel échantillon (décision 2) à partir de la racine.
- Elle descend en rejouant les actions de l'arbre sur cet échantillon. Les actions sont identifiées par une clé stable : type, code, choix, uid. Les uids survivent au clonage, et les cibles adverses sont publiques.

**Sélection**
- PUCT avec disponibilité, comme ISMCTS : `Q + c·P·√N_dispo / (1 + n)`.
- `N_dispo` compte les itérations où l'action était légale. Une pioche en cours de tour change les actions possibles d'un échantillon à l'autre.

**Feuilles**
- Depuis la feuille, l'IA rapide termine le tour sur l'échantillon (sans information cachée), puis joue le tour adverse ; la position est évaluée **au début du tour suivant** du joueur. Toutes les feuilles sont ainsi au même horizon, réponse adverse comprise.
- La valeur est ramenée à une probabilité :
  - **sans réseau** : `σ(évaluation / T)`, la fonction logistique, avec T calibré sur les parties de l'IA rapide ;
  - **victoire ou défaite** : 1 ou 0.
- Une arête jamais visitée prend pour Q la valeur moyenne de son nœud (FPU) : les priors décident de l'ordre d'exploration.
- **Priors sans réseau** : softmax des évaluations à un coup de l'IA rapide (température 3 points d'évaluation), mêlé d'un quart d'uniforme pour qu'un coup mal noté à un coup reste exploré.

**Mesures (déc. 2026, 20 cœurs, 400 matchs Bo3 contre l'IA rapide)**
- Calibration de T : régression logistique du résultat sur l'évaluation au début de chaque tour, 7 262 positions de 600 parties de l'IA rapide. Perte minimale à T ≈ 50 à 80 (0,627, contre 0,693 au hasard) : **T = 60**. L'évaluation linéaire prédit donc mal la victoire, d'où l'intérêt du réseau de valeur.
- Variantes essayées, à 50 simulations : feuilles évaluées sans le tour adverse, priors uniformes → 48 à 52 % ; tour adverse joué seulement après `end` → 33 % (horizons incohérents) ; déroulé jusqu'au tour suivant avec priors uniformes → 41 % ; avec priors de l'IA rapide → **55,5 à 60 %** ; cPuct 0,5 → 50 %, 3 → 58,5 % ; température des priors 1 → 54,5 %, 8 → 50,5 %.
- Réglage retenu : 50 simulations, cPuct 1,5, T 60 : **56,8 %** sur 400 matchs. Coût : ~3,6 s par partie et par cœur (≈ 5,5 parties/s sur 20 cœurs) ; 100 simulations : 58 % pour un coût double.
- Inférence du réseau en TypeScript : 22 µs par valeur, 54 µs pour les priors de 5 actions.

**Réactions pendant la recherche**
- Les réactions adverses (blocages) se jouent pendant `applyAction`, par l'agent d'anticipation de l'IA rapide (`lookaheadAgent`, exporté).
- Les réactions de l'IA forte elle-même, son dé de Gig et son mulligan restent ceux de l'IA rapide à l'étape 1.

**Choix final et réglages**
- L'IA joue l'action la plus visitée.
- En auto-jeu, elle tire plutôt selon les visites, avec une température de 1 pendant les 2 premiers tours, et un bruit de Dirichlet est ajouté à la racine (AlphaZero).
- `MctsOptions` : `{ simulations, cPuct, T, temperature, dirichlet }`. Le tour adverse est toujours joué avant d'évaluer (voir Feuilles) : sans lui, la recherche ne battait pas l'IA rapide.
- **Budget** : 50 simulations par décision (mesures ci-dessus), multipliées par le facteur du mode.

Alternatives écartées :

- **PIMC** (une recherche complète par échantillon, puis un vote) : il coûte plus cher pour le même budget et ne partage pas les statistiques entre les échantillons.
- **MO-ISMCTS** (un arbre par joueur) : il n'est utile que si l'on veut modéliser les décisions cachées de l'adversaire dans l'arbre. C'est hors objectif, car l'adversaire joue dans la simulation par sa politique.

### 5. IA forte, étape 2 : réseaux politique et valeur
**Encodage** (`reseau/encodage.ts`). Il ne contient que ce que voit le joueur.

- **Scalaires** :
  - les 25 caractéristiques de l'IA rapide ;
  - le tour ;
  - premier ou second joueur ;
  - Eddies prêts ;
  - dés restants du Fixer ;
  - le nombre de cartes en main adverse, sans leur contenu.
- **Sacs de cartes** par zone, indexés dans un vocabulaire figé (`vocabulaire` enregistré avec le modèle ; un code inconnu est ignoré) :
  - ma main ;
  - mon terrain, séparé en prêt et épuisé ;
  - le terrain adverse ;
  - mes Gear et les Gear adverses ;
  - mes Legends selon leur état : face visible, face cachée, en jeu ;
  - les Legends adverses visibles ;
  - ma défausse et la défausse adverse.
- **Taille** : ~10 zones × ~350 codes, soit ~3500 entrées très creuses (moins de 80 non nulles).

**Architecture**
- **Tronc** : une couche creuse (somme de colonnes), puis 256 → ReLU → 128 → ReLU.
- **Tête de valeur** : 128 → sigmoïde, pour la probabilité de gagner la partie.
- **Tête de politique** : chaque action légale est encodée par son type (7), le code de la carte jouée ou vendue, le code de l'unité qui agit, le code de la cible, la cible (amie, adverse ou Gigs), le mode et la valeur.
  - Ce code passe par une couche creuse de 128, ce qui donne un logit `⟨tronc, action⟩ + biais`, suivi d'un softmax sur les actions légales.
  - On gère ainsi des ensembles d'actions variables sans sortie fixe.

**Entraînement en PyTorch** (`reseau/entrainer.py`, avec `requirements.txt` : torch, numpy)
- Il lit les échantillons d'auto-jeu en JSON Lines (indices creux, actions, visites, résultat).
- Perte : entropie croisée binaire sur la valeur, entropie croisée sur la politique (cible : visites normalisées), et L2.
- Optimiseur : Adam.
- Il tourne dans un environnement Python propre au projet (`scripts/simulateur/reseau/.venv`, ignoré par Git), avec un PyTorch CUDA 12.8 qui reconnaît le GPU RTX 5070 (série 50). Il utilise le GPU si `torch.cuda.is_available()`, sinon le CPU. Le PyTorch global de la machine, compilé sans CUDA, n'est pas touché.
- Il écrit `modele.json` : architecture, vocabulaire et poids en listes de nombres.

**Inférence en TypeScript** (`reseau/modele.ts`)
- `Float32Array`, avec accumulation creuse pour la première couche.
- **Coût visé** : < 50 µs par position.
- **Parité** : un test compare la sortie TypeScript à celle de PyTorch, sur un petit modèle de test généré par le script Python et versionné dans `tests/fixtures/`. Le test tourne sans Python.

**Pourquoi pas ONNX pour l'inférence, contrairement à la suggestion « PyTorch + ONNX »**
- La recherche évalue une position à la fois, dans 19 fils de calcul.
- Avec `onnxruntime-node`, chaque appel traverse la frontière native, pour un coût de quelques dizaines de µs, sans profit pour un réseau de cette taille.
- Il ajoute aussi une dépendance native par fil.
- PyTorch garde ce qu'il fait de mieux, l'entraînement. Le TypeScript fait l'inférence sans surcoût.
- Si le réseau grossit un jour (convolutions, attention), ONNX redeviendra pertinent ; le format `modele.json` reste convertible.

**Usage dans l'IA forte**
- La valeur du réseau remplace `σ(évaluation/T)` aux feuilles.
- La politique donne le `P` du PUCT ; sans réseau, `P` vient de l'évaluation à un coup de l'IA rapide.
- Les réactions et le dé de Gig de l'IA forte choisissent par une évaluation à un coup avec la valeur du réseau. Le mulligan reste la règle de l'IA rapide.

### 6. Boucle d'entraînement par auto-jeu (`reseau/autojeu.ts`, commande `entrainer`)
- **Itération 0** : des parties de l'IA forte sans réseau fournissent les premiers échantillons, ce qui amorce les réseaux.
- **Itération k** :
  1. Auto-jeu : N matchs Bo3 de l'IA forte contre elle-même, avec le meilleur réseau courant, sur les decks méta représentants et le deck du joueur. Les échantillons sont renvoyés par les fils de calcul avec les résultats.
  2. Entraînement : `python reseau/entrainer.py` sur une fenêtre glissante des dernières itérations.
  3. Évaluation : le nouveau réseau joue P parties appariées contre le meilleur courant. Au-delà de 55 %, il devient le meilleur courant.
- **Reprise** : chaque itération écrit son dossier `data/ia-entrainement/iter-<k>/` (échantillons, modèle, taux) et un `etat.json`.
  - `/data` est ignoré par Git.
  - Une relance reprend après la dernière itération complète.
- **Adoption finale** (décision 7) : le meilleur réseau, dans l'IA forte, contre l'IA forte en place, sur 1000 paires de parties (2000 parties).

### 7. Fichiers d'IA et adoption par paliers
- `scripts/simulateur/ia-forte.json` (versionné) :

  ```json
  { "simulations": 200, "cPuct": 1.5, "T": 20, "reseau": "reseau/modele.json" | null,
    "adoption": { "contre": "rapide" | "forte", "taux": 0.61, "parties": 2000, "date": "…" } }
  ```

- **Absence du fichier** : il n'y a pas d'IA forte en place, et tout utilise l'IA rapide.
- **Étape 1** (`entrainer --etape mcts`) : l'IA Monte-Carlo sans réseau affronte l'IA rapide.
- **Étape 2** (`entrainer --etape reseau --mode …`) : boucle d'auto-jeu, puis duel contre l'IA forte en place.
- **Seuil** : plus de 55 % sur 2000 parties pour être adoptée. Sinon, `ia-forte-candidate.json` et `reseau/modele-candidat.json` sont écrits et ignorés par Git.
- **Commande `duel --a <spec> --b <spec> --parties N`** : elle mesure deux IA, sans rien adopter.

### 8. Modes rapide, normal et long
Table unique dans `modes.ts`, lue par toutes les commandes :

| | rapide | normal | long |
|---|---|---|---|
| IA publiée | rapide | forte, `simulations` du fichier | forte, simulations × 4 |
| guide : échelle des volumes | 0,05 | 1 | 2 |
| guide : matchs Bo3 publiés par adversaire | 40 | 200 | 400 |
| meilleur-deck : échelle / trios | 0,05 / 4 | 1 / 8 | 2 / 16 |
| meilleur-deck : matchs de validation par adversaire | 40 | 200 | 400 |
| entrainer : itérations × matchs d'auto-jeu | 3 × 300 | 12 × 1500 | 30 × 3000 |

- Les durées estimées sont calibrées sur une mesure, puis affichées au lancement : environ 5 min, 1 à 2 h et 4 à 6 h pour le guide ; environ 1 h, 4 h et 12 h pour l'entraînement.
- Sans `--mode`, la commande s'arrête et affiche la table.
- `--echelle` et `--trios` restent disponibles pour remplacer une valeur du mode.

Les skills `guide-deck` et `meilleur-deck`, et la nouvelle `entrainer-ia`, posent la question du mode (outil de questions) s'il n'est pas dans la demande.

### 9. Découpage des fichiers
- **`etude.ts`** (500 lignes) est découpé avant d'y toucher :
  - `etude/matchups.ts` ;
  - `etude/cartes.ts` ;
  - `etude/optimisation.ts` ;
  - `etude/index.ts`.
- **`guide/analyses.ts`** (420 lignes) : la partie par adversaire part dans `guide/adversaires.ts`.
- **Nouveaux fichiers** :
  - `information.ts` (échantillonnage) ;
  - `match-bo3.ts` ;
  - `resultats.ts` (taux) ;
  - `modes.ts` ;
  - `agents.ts` (`AgentSpec` vers `Agent`, cache des réseaux) ;
  - `mcts/arbre.ts`, `mcts/agent.ts` ;
  - `reseau/encodage.ts`, `reseau/modele.ts`, `reseau/autojeu.ts`, `reseau/entrainer.py`, `reseau/requirements.txt`.
- Chaque fichier reste sous ~400 lignes.

## Risques / Compromis

- **[Durée]** L'IA forte est environ 50 fois plus lente.
  → Elle est réservée aux étapes publiées, et le mode rapide ne l'utilise pas. Le budget de simulations est réglé par mode et mesuré.
- **[Une IA forte qui ne bat pas l'IA rapide]** Le bruit d'un échantillon, et une évaluation linéaire mal calibrée en milieu de tour, peuvent l'empêcher de gagner.
  → Adoption par seuil : rien ne change si elle échoue. T est calibré sur des parties réelles. L'IA forte avec une seule itération par action retrouve l'IA rapide, donc elle ne peut pas être pire qu'elle à budget suffisant, sauf par le bruit.
- **[Fusion de stratégies de la déterminisation]** L'IA choisit comme si elle voyait l'échantillon.
  → C'est une limite connue et acceptée : les bases AlphaZero sur déterminisation restent fortes en pratique dans les jeux de cartes. Elle est affichée dans la Méthode.
- **[Changement des chiffres publiés]** Bo3, information cachée et IA forte changent les pourcentages.
  → Les nouveaux guides le disent dans la Méthode. Les anciens guides ne sont pas comparables.
- **[Python absent sur une autre machine]** → Seul `entrainer --etape reseau` en a besoin. La commande vérifie `python -c "import torch"` au lancement et explique l'installation (`pip install -r scripts/simulateur/reseau/requirements.txt`).
- **[Mémoire des échantillons]** On compte ~40 décisions par partie et 3000 matchs par itération en mode long, soit environ 300 000 échantillons creux par itération.
  → Ils sont écrits sur disque au fil des lots, et non gardés en mémoire.
- **[Hypothèse sur le premier joueur des parties 2 et 3]** On suppose que le perdant commence.
  → La règle est isolée dans une fonction, facile à changer.

## Plan de migration

- `poids-appris.json` ne change pas : c'est l'IA rapide.
- Sans `ia-forte.json`, les commandes produisent les mêmes étapes qu'avant, en Bo3 et avec l'information cachée.
- Les tableaux de bord modèles (guide et meilleur deck) reçoivent de nouvelles colonnes (`partie_1`, `parties_2_3`, `matchs`). La colonne `victoires` devient un taux de matchs. Les skills indiquent comment l'afficher à la prochaine publication ; les modèles existants ne sont pas modifiés.
- Pour revenir en arrière, on supprime `ia-forte.json`.

## Questions ouvertes

- Qui commence les parties 2 et 3 ? Hypothèse retenue : le perdant (décision 3).
- Le budget par défaut (`simulations`, T, `cPuct`) sera fixé après les mesures de l'étape 1.
