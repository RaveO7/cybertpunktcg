# simulateur-matchs-bo3 Specification

## Purpose
Jouer les matchups du simulateur comme en tournoi : des matchs au meilleur des trois parties, une liste adverse inconnue en partie 1 puis connue, et le side deck utilisé entre les parties.

## Requirements

### Requirement: Match au meilleur des trois parties
Un match SHALL se terminer dès qu'un joueur a gagné deux parties, ou après trois parties.

Une partie nulle ne compte pour personne. Un match sans vainqueur au bout de trois parties est nul et compte pour moitié.

Le joueur qui commence la partie 1 est tiré au sort. Ensuite, le perdant de la partie précédente commence ; après une partie nulle, celui qui n'a pas commencé la précédente commence.

#### Scenario: Deux victoires d'affilée
- **WHEN** le même joueur gagne les parties 1 et 2
- **THEN** le match s'arrête après deux parties et ce joueur le gagne

#### Scenario: Perdant au départ
- **WHEN** le joueur B perd la partie 1
- **THEN** B commence la partie 2

#### Scenario: Match nul
- **WHEN** les trois parties donnent une victoire chacun et une partie nulle
- **THEN** le match est nul et compte 0,5 pour chaque joueur

### Requirement: Liste adverse inconnue en partie 1
En partie 1, chaque IA MUST ignorer la liste adverse. Pour ses anticipations, elle SHALL échantillonner les cartes cachées de l'adversaire :
- d'abord parmi les decks méta compatibles avec ce qu'elle a vu (Legends révélées, cartes jouées) ;
- sinon parmi les cartes jouables des couleurs vues.

#### Scenario: Legends révélées
- **WHEN** l'adversaire a révélé deux Legends que seuls deux decks méta contiennent
- **THEN** les échantillons de sa main et de son deck sont tirés de ces deux decks uniquement

#### Scenario: Aucun deck compatible
- **WHEN** aucune liste méta ne contient toutes les cartes vues
- **THEN** les cartes cachées sont tirées parmi les cartes jouables des couleurs vues, et la partie se déroule sans erreur

### Requirement: Liste adverse connue en parties 2 et 3
En parties 2 et 3, chaque IA SHALL connaître la liste que l'adversaire a jouée en partie 1. Elle MUST NOT connaître les changements de side faits par l'adversaire entre les parties. Ses échantillons partent donc de la liste de la partie 1.

#### Scenario: Adversaire qui a sidé
- **WHEN** l'adversaire a échangé deux cartes avec son side avant la partie 2
- **THEN** l'IA échantillonne sa main d'après sa liste de partie 1, sans les deux nouvelles cartes, tant qu'elle ne les a pas vues

### Requirement: Side entre les parties
Un deck étudié qui a un plan de side SHALL appliquer, avant les parties 2 et 3, les échanges prévus contre l'archétype adverse. Ces échanges sont identifiés par le trio de Legends de l'adversaire, connu après la partie 1. Un deck sans plan joue les trois parties avec sa liste.

#### Scenario: Plan de side contre l'adversaire
- **WHEN** le deck a un plan « +2 carte X, −2 carte Y » contre l'archétype adverse
- **THEN** les parties 2 et 3 sont jouées avec ces deux échanges, et la partie 1 avec la liste de base

#### Scenario: Deck sans side
- **WHEN** le deck n'a pas de plan de side
- **THEN** les trois parties utilisent la même liste

### Requirement: Taux de matchs gagnés
Tout matchup publié (étude, guide, recherche du meilleur deck) SHALL donner :
- le taux de matchs Bo3 gagnés ;
- le taux de victoire en partie 1 ;
- le taux de victoire en parties 2 et 3 ;
- le nombre de matchs joués.

#### Scenario: Ligne de matchup
- **WHEN** un guide est produit
- **THEN** chaque adversaire a son taux de matchs gagnés, ses taux de partie 1 et de parties 2-3, et son nombre de matchs

### Requirement: Matchs reproductibles
Un match MUST donner le même résultat pour la même graine, les mêmes decks, les mêmes IA et les mêmes plans de side. Les matchs comparés entre eux SHALL être joués des deux côtés de la table avec la même graine.

#### Scenario: Même graine
- **WHEN** un match est rejoué avec les mêmes entrées
- **THEN** il donne les mêmes parties et le même vainqueur
