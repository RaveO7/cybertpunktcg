# simulateur-recherche-deck Specification

## Purpose
Trouver par simulation le meilleur deck possible sans partir d'une liste existante : choix des trois Legends et des cartes, dans le respect des règles de construction de l'app, puis publication du résultat en tableau de bord.

## Requirements

### Requirement: Decks toujours conformes aux règles de construction
Tout deck généré, croisé, muté ou proposé par le simulateur SHALL respecter les règles de construction de l'app :
- 3 Legends de noms distincts ;
- 40 à 50 cartes hors Legends ;
- au plus 3 exemplaires d'une même carte, deck et side compris ;
- par couleur, aucune carte de RAM supérieure au total de RAM des Legends de cette couleur ;
- side de 7 cartes au plus.

#### Scenario: Deck généré au hasard
- **WHEN** la recherche crée un deck initial pour un trio
- **THEN** l'analyse de deck de l'app ne lui trouve aucune anomalie

#### Scenario: Mutation qui dépasserait les limites
- **WHEN** une mutation ajouterait un 4ᵉ exemplaire, une 51ᵉ carte ou une carte hors RAM
- **THEN** le deck est réparé ou la mutation écartée, et le deck reste conforme

### Requirement: Cartes interdites jamais proposées
Le simulateur MUST NOT proposer une carte non légale (« not-legal ») ou non codée par son moteur, que ce soit comme Legend, carte du deck ou carte de side. La règle vaut pour la recherche du meilleur deck, l'optimisation de liste et le side des guides existants.

#### Scenario: Carte bannie
- **WHEN** une carte est marquée « not-legal » dans la base de production
- **THEN** elle n'apparaît dans aucun deck ni side proposé

#### Scenario: Legend non codée
- **WHEN** une Legend fait partie des cartes non prises en charge par le moteur
- **THEN** aucun trio ne la contient

### Requirement: Recherche sur tous les trios
La recherche SHALL considérer tous les trios de Legends permis :
1. un criblage court de chaque trio ;
2. une évolution génétique des meilleurs trios, avec une taille de deck libre entre 40 et 50 cartes ;
3. une validation finale des meilleurs decks sur des matchs Bo3 neufs, joués par l'IA forte en place.

Le mode (rapide, normal ou long) MUST fixer le nombre de trios retenus et le volume de parties. Le nombre de trios et l'échelle restent réglables pour remplacer ceux du mode.

#### Scenario: Classement complet
- **WHEN** le criblage est terminé
- **THEN** chaque trio permis a un taux de victoire et un rang, et seuls les mieux classés passent à l'évolution

#### Scenario: Essai rapide
- **WHEN** la recherche est lancée en mode rapide
- **THEN** elle parcourt toutes les étapes en quelques minutes, avec des volumes réduits et l'IA rapide seule

### Requirement: Adversaires de la recherche
Les decks SHALL être évalués contre les archétypes méta de la base de production (un représentant par trio) et contre un panthéon des meilleurs decks trouvés pendant la recherche.

Chaque évaluation MUST se jouer en matchs Bo3 des deux côtés de la table :
- criblage et évolution : par l'IA rapide, sans side, avec pour note le taux de victoire par partie ;
- validation finale : par l'IA forte en place, avec le side du deck gagnant.

#### Scenario: Panthéon des decks
- **WHEN** une génération produit un deck meilleur que tous ceux du panthéon
- **THEN** il rejoint le panthéon et sert d'adversaire aux générations suivantes

#### Scenario: Validation avec side
- **WHEN** le side du meilleur deck est calculé
- **THEN** ses matchups publiés sont des matchs Bo3 où le side est appliqué entre les parties

### Requirement: Résultat publié en tableau de bord
À la fin de la recherche, le résultat SHALL être publié en tableau de bord privé. Il contient :
- le classement des trios ;
- l'évolution du meilleur taux de victoire par génération ;
- le meilleur deck, sa liste au format texte importable dans l'app et ses Legends ;
- ses matchups contre chaque adversaire, en taux de matchs Bo3 gagnés, avec le détail partie 1 et parties 2-3 ;
- son side de 7 cartes.

Chaque nombre affiché MUST provenir des données de la recherche.

#### Scenario: Liste importable
- **WHEN** la liste texte du meilleur deck est collée dans l'import de deck de l'app
- **THEN** toutes les cartes sont reconnues et le deck est valide

#### Scenario: Méthode affichée
- **WHEN** on ouvre le tableau de bord
- **THEN** il indique :
  - le mode et les volumes de parties ;
  - l'IA utilisée à chaque étape (rapide ou forte, avec son taux d'adoption) ;
  - les limites : méta de la base de production, marge d'erreur, liste adverse déduite en partie 1.
