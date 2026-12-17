# simulateur-ia Specification

## Purpose
Faire apprendre au simulateur de parties une IA de plus en plus forte (évaluation, blocages, mulligan, dés de Gig), utilisée ensuite par toutes les études, les guides de deck et la recherche du meilleur deck.

## Requirements

### Requirement: Génome complet de l'IA
Une IA du simulateur SHALL être décrite par un génome qui comprend :
- ses poids d'évaluation des actions ;
- ses poids d'évaluation des réactions (dont les blocages) ;
- sa règle de mulligan (catégories de mains de départ à renvoyer) ;
- sa politique de choix du dé de Gig.

Le premier poids (écart de Gigs) MUST rester fixe, car il sert d'échelle.

#### Scenario: Réactions jugées par leurs propres poids
- **WHEN** deux IA ne diffèrent que par leurs poids de réaction et qu'un blocage est possible
- **THEN** elles peuvent faire des choix de blocage différents, avec les mêmes choix d'actions principales

#### Scenario: Échelle conservée
- **WHEN** un génome est muté ou croisé
- **THEN** son premier poids d'évaluation vaut toujours 10

### Requirement: Apprentissage par population et croisement
L'apprentissage SHALL faire évoluer une population d'IA, génération après génération :
- sélection des meilleures ;
- croisement de deux parents ;
- mutation ;
- conservation des meilleures sans modification.

Toutes les parties d'une génération MUST être réparties ensemble sur les fils de calcul disponibles.

#### Scenario: Génération suivante
- **WHEN** une génération a été évaluée
- **THEN** la suivante contient les meilleures IA inchangées et des enfants issus du croisement puis de la mutation de deux parents sélectionnés

#### Scenario: Reproductibilité
- **WHEN** l'apprentissage est relancé avec la même graine et les mêmes decks
- **THEN** il produit les mêmes génomes

### Requirement: Adversaires variés
Chaque IA d'une génération SHALL être évaluée contre le champion courant et contre un panthéon d'anciens champions de taille bornée. Chaque partie MUST être jouée des deux côtés de la table avec la même graine.

#### Scenario: Entrée au panthéon
- **WHEN** une génération produit un nouveau champion
- **THEN** l'ancien champion rejoint le panthéon, et le plus ancien en sort si le panthéon est plein

### Requirement: Adoption du champion
À la fin de l'apprentissage, le champion SHALL remplacer l'IA en place uniquement s'il la bat à plus de 55 % sur 2000 parties neuves. Sinon, il MUST être enregistré dans un fichier à part, sans toucher l'IA en place. Le taux mesuré SHALL être affiché et enregistré dans les deux cas.

#### Scenario: Champion meilleur
- **WHEN** le champion gagne 58 % des parties contre l'IA en place
- **THEN** il devient l'IA en place utilisée par les études et les guides

#### Scenario: Champion insuffisant
- **WHEN** le champion gagne 53 % des parties contre l'IA en place
- **THEN** l'IA en place ne change pas et le champion est écrit dans le fichier des candidats

### Requirement: IA complète utilisée partout
L'IA rapide (l'IA en place apprise par population) SHALL jouer complète, avec ses poids d'évaluation, ses poids de réaction, sa règle de mulligan et sa politique de Gig, dans toutes les étapes de volume :
- les études ;
- l'optimisation et le tri du side des guides ;
- le criblage et l'évolution de la recherche du meilleur deck.

Elle sert aussi d'évaluation de l'IA forte tant qu'aucun réseau n'est adopté. Une IA enregistrée dans l'ancien format (poids d'évaluation seuls) MUST rester utilisable avec les politiques par défaut.

#### Scenario: Ancien fichier
- **WHEN** l'IA en place ne contient que des poids d'évaluation
- **THEN** les réactions utilisent ces mêmes poids, le mulligan suit la règle par défaut et le dé de Gig est choisi par évaluation

### Requirement: Information cachée de l'IA rapide
Quand elle anticipe une action, l'IA rapide MUST NOT utiliser :
- la main de l'adversaire ;
- l'ordre des pioches ;
- l'identité des Legends adverses face cachée.

Elle SHALL les remplacer par un échantillon compatible avec ce qu'elle sait. Ce qu'elle sait de la liste adverse dépend de la partie du match : liste inconnue en partie 1, liste de la partie 1 ensuite.

#### Scenario: Legend face cachée
- **WHEN** l'adversaire a une Legend face cachée
- **THEN** l'anticipation de l'IA la remplace par une Legend tirée parmi celles que l'adversaire peut avoir et qui ne sont pas encore révélées

#### Scenario: Partie isolée hors match
- **WHEN** une partie est jouée seule, hors d'un match Bo3
- **THEN** l'IA la traite comme une partie 1 : liste adverse inconnue
