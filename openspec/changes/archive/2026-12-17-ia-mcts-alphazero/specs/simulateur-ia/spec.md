# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: IA complète utilisée partout
L'IA rapide (l'IA en place apprise par population) SHALL jouer complète, avec ses poids d'évaluation, ses poids de réaction, sa règle de mulligan et sa politique de Gig, dans toutes les étapes de volume :
- les études ;
- l'optimisation et le tri du side des guides ;
- le criblage et l'évolution de la recherche du meilleur deck.

Elle sert aussi d'évaluation de l'IA forte tant qu'aucun réseau n'est adopté. Une IA enregistrée dans l'ancien format (poids d'évaluation seuls) MUST rester utilisable avec les politiques par défaut.

#### Scenario: Ancien fichier
- **WHEN** l'IA en place ne contient que des poids d'évaluation
- **THEN** les réactions utilisent ces mêmes poids, le mulligan suit la règle par défaut et le dé de Gig est choisi par évaluation
