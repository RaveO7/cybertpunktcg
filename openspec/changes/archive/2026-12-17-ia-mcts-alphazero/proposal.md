## Pourquoi

L'IA du simulateur est gloutonne : elle choisit chaque action en regardant un seul coup devant elle, avec une évaluation linéaire.
- Elle ne planifie pas l'enchaînement d'un tour (vendre, poser, attaquer dans le bon ordre).
- Ses écarts entre decks sont plus fiables que ses pourcentages absolus, ce que chaque guide doit rappeler.

Les parties simulées ne ressemblent pas non plus aux vraies :
- un tournoi Cyberpunk TCG se joue en matchs au meilleur des trois parties (Bo3), pas en parties isolées ;
- en partie 1, on ne connaît pas la liste adverse ; en parties 2 et 3, on la connaît et on peut changer des cartes avec son side deck.

L'IA actuelle, elle, connaît toujours la liste exacte de l'adversaire.

## Ce qui change

- **IA forte en deux étapes**, chacune adoptée seulement si elle bat l'IA en place à plus de 55 %. Elle choisit ses actions par recherche arborescente Monte-Carlo, sur des échantillons de ce qu'elle ne voit pas (ISMCTS).
  1. **Monte-Carlo** : la recherche explore les enchaînements d'actions du tour. Chaque position atteinte est jugée par l'évaluation linéaire actuelle.
  2. **Réseaux politique et valeur**, à la manière d'AlphaZero :
     - un réseau de valeur remplace l'évaluation linéaire ;
     - un réseau de politique oriente la recherche ;
     - les deux réseaux s'entraînent sur des parties de l'IA contre elle-même ;
     - l'entraînement se fait en PyTorch (Python). Le réseau est ensuite utilisé directement dans le simulateur, en TypeScript, sans dépendance native.
- **Deux niveaux d'IA** :
  - l'IA rapide (gloutonne actuelle) garde le criblage, l'évolution et l'optimisation, qui demandent des centaines de milliers de parties ;
  - l'IA forte joue la démo, les matchups affichés des guides, la validation du side et la validation finale de la recherche du meilleur deck.
- **Information cachée réaliste**, pour les deux IA :
  - ni la main, ni l'ordre des pioches, ni les Legends face cachée de l'adversaire ne sont connus ;
  - en partie 1 d'un match, la liste adverse est inconnue : elle est déduite des cartes vues et des decks méta compatibles ;
  - en parties 2 et 3, la liste vue en partie 1 est connue.
- **Matchs en Bo3** partout où un matchup est mesuré :
  - le side est appliqué entre les parties, quand le deck étudié en a un ;
  - les résultats donnent le taux de matchs gagnés, avec le détail partie 1 et parties 2-3.
  - **BREAKING** (données des tableaux de bord) : la colonne `victoires` des matchups devient le taux de matchs Bo3 gagnés, et non plus de parties.
- **Modes rapide, normal et long** pour `entrainer`, `guide` et `meilleur-deck`. Ils fixent les volumes de parties et le budget de l'IA forte. Les skills demandent le mode quand il n'est pas donné.

## Capacités

### Nouvelles capacités
- `simulateur-ia-forte` :
  - IA Monte-Carlo à information cachée ;
  - réseaux politique et valeur, avec leur entraînement par auto-jeu ;
  - adoption par paliers ;
  - choix entre IA rapide et IA forte selon l'usage.
- `simulateur-matchs-bo3` :
  - match au meilleur des trois parties ;
  - connaissance de l'adversaire partie par partie ;
  - side entre les parties ;
  - taux de matchs gagnés.

### Capacités modifiées
- `simulateur-ia` : l'IA rapide ne connaît plus la main, l'ordre des pioches ni les Legends cachées adverses. La liste adverse n'est connue que si le match le permet.
- `simulateur-recherche-deck` :
  - la validation finale et les matchups publiés se jouent en Bo3 avec l'IA forte ;
  - les modes rapide, normal et long remplacent l'échelle comme réglage principal.

## Impact

- `scripts/simulateur/` :
  - `ia.ts`, pour l'échantillonnage de l'information cachée ;
  - `match.ts`, `worker.ts`, `pool.ts`, pour les tâches Bo3 et la description sérialisable de l'agent ;
  - `etude.ts`, `guide/*` et `recherche/*`, pour les taux en Bo3 et les deux niveaux d'IA ;
  - nouveaux dossiers `mcts/` (recherche) et `reseau/` (encodage, inférence, auto-jeu, script d'entraînement Python).
- `scripts/simulate-matchs.ts` : nouvelles commandes `entrainer` et `duel`, et option `--mode`.
- Nouveaux fichiers d'IA versionnés :
  - `ia-forte.json` : réglages de l'IA forte adoptée ;
  - `reseau/modele.json` : poids du réseau adopté.
- Python 3.12 et PyTorch, pour l'entraînement seulement ; `scripts/simulateur/reseau/requirements.txt`. Aucune nouvelle dépendance npm.
- Skills de projet :
  - `guide-deck` et `meilleur-deck` : question du mode, Bo3 et nouvelles colonnes ;
  - nouvelle skill `entrainer-ia`.
- Aucun changement du site, de l'API ni de la base : seuls les outils hors ligne sont touchés. Livraison de niveau `aucun`.
