# Simulateur Cyberpunk TCG — mode d'emploi

| Slash | Exemple | Ce que ça fait |
|---|---|---|
| `/guide-deck` | `/guide-deck Opti Adam Smasher / Padre / V normal` | Guide complet d'un deck contre le méta : matchups, classement du méta, meilleure version, mains de départ, plan de jeu et side de 7 cartes. |
| `/guide-deck` + collection | `/guide-deck Opti Adam Smasher / Padre / V avec ma collection` | Le même guide, mais les améliorations et le side n'utilisent que les cartes que tu possèdes. |
| `/guide-deck` + lien et collection | `/guide-deck https://cybertpunktcg.vercel.app/en/decks/meta/cmxebagrr0001lc08i8whbk92 avec ma collection normal` | Reprend ce deck méta, remplace les cartes qui te manquent par tes meilleures cartes (testées en simulation), puis fait le guide complet. |
| `/guide-deck` + retirer | `/guide-deck https://cybertpunktcg.vercel.app/en/decks/meta/cmx8lj3yv006al808tm9530ky avec ma collection, enlève 1 Pyramid Song, 3 Towerfall, 1 Nocturne OP55 N1, 1 MaxTac Suppression Team normal` | Sort ces cartes du deck, les remplace par tes meilleures cartes (testées en simulation), puis fait le guide complet. |
| `/guide-deck` + contre | `/guide-deck Opti Adam Smasher / Padre / V contre Dexter / Jackie Mama / Padre` | Duel ciblé : tout le guide (matchup, plan de jeu, side) est calculé contre ce seul deck. |
| `/meilleur-deck` | `/meilleur-deck normal` | Cherche le meilleur deck possible en partant de zéro, parmi tous les trios de Legends. |
| `/meilleur-deck` + collection | `/meilleur-deck normal avec ma collection` | Cherche le meilleur deck que tu peux construire avec tes propres cartes. |
| `/entrainer-ia` | `/entrainer-ia mcts` | Rend l'IA plus forte (étape `mcts`, puis `reseau`) ; elle n'est adoptée que si elle bat l'actuelle. |

Modes : `rapide` (minutes, indicatif), `normal` (heures, fiable), `long` (le plus précis). Sans mode, Claude te le demande.

Le simulateur fait jouer des parties entre deux IA pour mesurer la force des decks. Il est séparé du site : il lit la base de production **en lecture seule** et ne modifie rien.

Le plus simple est de demander à Claude en langage courant : il lance la bonne **skill**, qui choisit la commande, la lance et publie le résultat en tableau de bord. Les commandes restent utilisables à la main (voir la fin).

---

## Ce que tu veux savoir → ce que tu demandes

| Ta question | À demander à Claude | Skill |
|---|---|---|
| Quel est le meilleur deck du méta actuel ? | « fais le guide de *Dexter / Saburo / Smasher* » puis regarde l'onglet **Classement** | `guide-deck` |
| Comment jouer et améliorer mon deck ? | « guide de mon deck *Opti Adam Smasher / Padre / V* » | `guide-deck` |
| Améliorer mon deck **avec mes cartes** seulement | « guide de *Opti Adam Smasher / Padre / V* avec ma collection » | `guide-deck` |
| Mon deck **contre un deck précis** | « *Opti Adam Smasher / Padre / V* contre *Dexter / Jackie Mama / Padre* » | `guide-deck` |
| Le meilleur deck possible, en partant de zéro | « trouve le meilleur deck » | `meilleur-deck` |
| Le meilleur deck possible **avec mes cartes** | « trouve le meilleur deck avec ma collection » | `meilleur-deck` |
| Rendre l'IA plus forte | « entraîne l'IA » | `entrainer-ia` |

Les options se combinent : « mon deck contre *X*, avec ma collection » marche aussi.

---

## Les modes : durée contre précision

Claude demande le mode s'il n'est pas précisé.

| Mode | Guide d'un deck | Meilleur deck | À quoi ça sert |
|---|---|---|---|
| `rapide` | ≈ 5 min | ≈ 10 min | Voir vite une tendance ; chiffres indicatifs |
| `normal` | ≈ 2 h | ≈ 4 h | Résultat fiable, publiable (recommandé) |
| `long` | ≈ 6 h | ≈ 10 h | Le plus précis ; IA forte avec 4 fois plus de réflexion |

Avec une collection, la recherche du meilleur deck ne crible que les trios de Legends que tu possèdes : elle dure à peu près autant.

---

## Les skills en détail

### `guide-deck` : le guide complet d'un deck

**Ce qu'il fait** : il fait jouer ton deck en matchs Bo3 contre chaque deck du méta (ou contre un seul deck visé), puis :
1. mesure ses matchups et classe tout le méta (tournoi toutes rondes) ;
2. teste des versions modifiées du deck (cartes en plus, en moins, échanges) et recommande la meilleure ;
3. étudie les mains de départ : lesquelles garder, quand faire un mulligan ;
4. calcule un side deck de 7 cartes et dit quoi rentrer contre chaque adversaire ;
5. rejoue la version recommandée pour le plan de jeu tour par tour et adversaire par adversaire.

**Ce que tu obtiens** : un tableau de bord avec des onglets Méta, Classement, Versions, Mains, Plan de jeu, Adversaires, Side, et la liste prête à copier dans l'app.

**Options** :
- **le deck** : un de tes decks (son nom dans l'app) ou un archétype méta (« Dexter / Saburo / Smasher »). Si plusieurs decks portent le même nom, Claude te demande lequel.
- **« avec ma collection »** : les échanges proposés et le side ne prennent que des cartes que tu possèdes, dans la limite de tes exemplaires.
- **« contre *deck* »** : duel ciblé. Ce deck devient le seul adversaire : matchup, versions, mains, plan de jeu et side sont tous pensés contre lui. Il peut s'agir d'un deck de joueur ou d'un archétype méta.

### `meilleur-deck` : le meilleur deck sans partir d'une liste

**Ce qu'il fait** :
1. **Criblage** : chaque trio de Legends permis reçoit quelques decks tirés au hasard (cartes populaires du méta, bonne courbe de coût) et joue contre le méta.
2. **Évolution** : les meilleurs trios évoluent sur plusieurs générations. Les meilleurs decks se croisent et mutent (cartes échangées, ajoutées, retirées), et seuls les plus forts restent. Les champions successifs rejoignent un « panthéon » que les suivants doivent battre aussi.
3. **Validation** : les 3 finalistes rejouent sur des matchs neufs, puis le side du gagnant est calculé.

Chaque deck respecte les règles de construction de l'app : 3 Legends, 40 à 50 cartes, 3 exemplaires au plus, RAM et légalité.

**Ce que tu obtiens** : un tableau de bord avec le meilleur deck (images, liste à copier), ses matchups, le classement des trios, la courbe d'évolution et le side.

**Option « avec ma collection »** : seuls les trios dont tu possèdes les 3 Legends, et qui permettent 40 cartes avec tes exemplaires, sont essayés. Deck et side ne contiennent que tes cartes, sans dépasser ce que tu as.

### `entrainer-ia` : rendre l'IA plus forte

**Les deux IA** :
- **IA rapide** : à chaque décision, elle note chaque coup possible et joue le meilleur. Elle sert pour les gros volumes de parties.
- **IA forte** : elle simule plusieurs suites possibles avant de jouer (Monte-Carlo). Elle ne voit pas les cartes cachées de l'adversaire : elle les imagine à partir de ce qu'elle a vu. Elle sert pour les résultats publiés en modes normal et long.

**Les étapes** :
1. **`mcts`** (≈ 15 min) : crée l'IA forte sans réseau de neurones.
2. **`reseau`** (plusieurs heures, sur la carte graphique) : l'IA joue contre elle-même et entraîne deux réseaux de neurones. L'un dit quels coups regarder en premier, l'autre juge qui est en train de gagner.

Une nouvelle IA n'est adoptée que si elle bat celle en place à plus de 55 %. Sinon rien ne change. Une fois adoptée, les guides et la recherche du meilleur deck s'en servent tout seuls.

**À faire maintenant** : aucune IA forte n'est encore adoptée, donc tout se joue avec l'IA rapide. Commence par « entraîne l'IA, étape mcts ».

---

## Comment un match est simulé (format Bo3, comme en tournoi)

- **Manche 1, à l'aveugle** : chaque IA ignore la liste adverse et la devine d'après les cartes vues et les decks méta connus.
- **Manches 2 et 3** : la liste adverse est connue et chaque deck applique son side contre le trio de Legends adverse.
- **Qui commence** :
  - Les matchs vont par paires miroirs : même tirage de cartes, mais chaque deck commence une fois. La chance de commencer s'annule.
  - Ensuite, le perdant d'une manche choisit qui commence la suivante. Il prend la place qui gagne le plus souvent : aujourd'hui, jouer en second, car le premier joueur ne gagne que 47 % des parties.
- Un match s'arrête dès deux victoires. Les tableaux donnent le % de matchs gagnés, ainsi que la manche 1 et les manches 2-3 séparément : l'écart entre les deux montre ce qu'apporte le side.

---

## Les commandes à la main

Elles se lancent depuis le dossier `simulateur/`. La première fois :
- `npm install` ;
- créer le fichier `.env` avec `SIM_DATABASE_URL` (l'adresse de la base de production, utilisée en lecture seule).

| Commande | Ce qu'elle fait |
|---|---|
| `npm run sim -- demo [--vs <archétype>] [--seed 1]` | Une partie commentée coup par coup |
| `npm run sim -- guide --deck "<nom>" --mode <mode> [--collection <id>] [--contre "<deck>"] [--out <dossier>]` | Calcule les données du guide d'un deck |
| `npm run sim -- meilleur-deck --mode <mode> [--collection <id>] [--trios 8] [--out <dossier>]` | Calcule les données de la recherche du meilleur deck |
| `npm run sim -- entrainer --etape mcts` | Étape 1 de l'IA forte |
| `npm run sim -- entrainer --etape reseau --mode <mode>` | Étape 2 : réseaux de neurones (GPU), reprend où il s'était arrêté |
| `npm run sim -- duel --a rapide --b forte [--parties 200]` | Compare deux IA sans rien adopter (`rapide`, `forte`, `candidate`, `mcts:<simulations>`) |
| `npm run sim -- apprendre` | Réentraîne l'IA rapide (population d'IA qui s'affrontent) |
| `npm run sim -- premier-joueur` | Remesure qui gagne le plus souvent, premier ou second joueur (à refaire après une nouvelle IA rapide) |
| `npm run sim -- etude` | Étude brute de ton deck de référence, sans tableau de bord |

**Options communes** :
- `--mode rapide|normal|long` : la durée (sans cette option, la commande affiche la table des modes) ;
- `--echelle x` : multiplie les volumes, pour un essai technique ;
- `--out` : le dossier de sortie.

**`--collection`** prend ton identifiant de compte (`cmuk0meq60007vb0w41w7b29y`) ou une adresse e-mail.

Les commandes `guide` et `meilleur-deck` écrivent des fichiers de données (`donnees/*.json`, images). C'est la skill qui les transforme en tableau de bord : à la main, on obtient les chiffres, pas la page.

---

## Limites à garder en tête

- Les deux joueurs ont la même IA : un deck qui demande un jeu très fin peut être sous-estimé.
- Le méta est celui des tournois enregistrés par le site, mis à jour chaque jour.
- Les quelques cartes que le moteur ne sait pas encore jouer ne sont jamais proposées.
- Un écart de moins de 2 points entre deux decks reste dans la marge d'erreur.
