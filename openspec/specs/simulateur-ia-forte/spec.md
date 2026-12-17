# simulateur-ia-forte Specification

## Purpose
Donner au simulateur une IA forte qui planifie ses tours par recherche Monte-Carlo sur l'information cachée, puis guidée par des réseaux politique et valeur entraînés en auto-jeu, et l'utiliser là où la précision compte plus que le volume.

## Requirements

### Requirement: Recherche Monte-Carlo à information cachée
L'IA forte SHALL choisir chaque action principale par recherche Monte-Carlo sur un arbre. Chaque simulation part d'un échantillon des informations qu'elle ne voit pas (voir le modèle d'information du match). Le nombre de simulations par décision MUST être réglable.

#### Scenario: Enchaînement gagnant
- **WHEN** une position permet de gagner ce tour par un enchaînement de deux actions, dont la première fait baisser l'évaluation immédiate
- **THEN** l'IA forte joue cet enchaînement alors que l'IA rapide ne le trouve pas

#### Scenario: Information cachée respectée
- **WHEN** l'IA forte décide
- **THEN** sa décision ne change pas si la main de l'adversaire et l'ordre des pioches sont remplacés par d'autres cartes compatibles avec ce qu'elle sait

#### Scenario: Reproductibilité
- **WHEN** une partie est rejouée avec la même graine et les mêmes réglages
- **THEN** l'IA forte fait les mêmes choix

### Requirement: Réseaux politique et valeur
L'IA forte SHALL pouvoir utiliser un réseau de valeur et un réseau de politique :
- le réseau de valeur estime la probabilité de gagner depuis ce que voit le joueur ; il MUST ignorer la main et le deck adverses ;
- le réseau de politique donne une probabilité a priori à chaque action légale.

Sans réseau adopté, elle utilise l'évaluation de l'IA rapide.

#### Scenario: Entrée du réseau de valeur
- **WHEN** deux positions ne diffèrent que par les cartes de la main adverse
- **THEN** le réseau de valeur leur donne la même estimation

#### Scenario: Pas de réseau
- **WHEN** aucun réseau n'est adopté
- **THEN** l'IA forte joue avec l'évaluation de l'IA rapide, sans erreur

### Requirement: Entraînement par auto-jeu
L'entraînement SHALL répéter des itérations de trois étapes :
1. parties de l'IA forte contre elle-même, en matchs Bo3, avec les decks méta et le deck du joueur ;
2. entraînement des réseaux sur ces parties : visites de la recherche pour la politique, résultat final pour la valeur ;
3. évaluation du nouveau réseau contre le meilleur réseau courant.

Le nouveau réseau ne devient le meilleur courant que s'il gagne plus de 55 % des parties de cette évaluation.

#### Scenario: Réseau refusé
- **WHEN** un nouveau réseau gagne 52 % contre le meilleur courant
- **THEN** le meilleur courant reste en place pour l'itération suivante

#### Scenario: Reprise
- **WHEN** un entraînement est interrompu puis relancé
- **THEN** il repart de la dernière itération terminée, avec ses parties et son meilleur réseau

### Requirement: Adoption par paliers
Une IA forte (Monte-Carlo seule, puis avec réseaux) SHALL devenir l'IA forte en place uniquement si elle bat l'IA forte en place à plus de 55 % sur 2000 parties neuves. Faute d'IA forte en place, elle doit battre l'IA rapide dans les mêmes conditions. Sinon, elle MUST être enregistrée comme candidate sans rien remplacer. Le taux mesuré SHALL être affiché et enregistré dans les deux cas.

#### Scenario: Première IA forte
- **WHEN** l'IA Monte-Carlo bat l'IA rapide à 61 % sur 2000 parties
- **THEN** elle devient l'IA forte en place, avec son taux et sa date

#### Scenario: Réseau insuffisant
- **WHEN** l'IA à réseaux bat l'IA forte en place à 54 %
- **THEN** l'IA forte en place ne change pas et le réseau est enregistré comme candidat

### Requirement: Deux niveaux d'IA selon l'usage
L'IA rapide SHALL jouer les étapes de volume : criblage et évolution de la recherche, optimisation et tri du side.

L'IA forte en place SHALL jouer les étapes publiées : démo, matchups et étude de jeu des guides, validation du side, validation finale et matchups de la recherche.

Le tableau de bord MUST indiquer quelle IA a produit chaque résultat.

#### Scenario: Guide en mode normal
- **WHEN** un guide est produit en mode normal et qu'une IA forte est en place
- **THEN** ses matchups sont joués par l'IA forte et l'onglet Méthode le dit

#### Scenario: Pas d'IA forte
- **WHEN** aucune IA forte n'est adoptée
- **THEN** toutes les étapes utilisent l'IA rapide et la Méthode l'indique

### Requirement: Modes rapide, normal et long
L'entraînement, le guide et la recherche du meilleur deck SHALL proposer trois modes : rapide, normal et long. Chaque mode fixe les volumes de parties et le budget de l'IA forte. Le mode rapide n'utilise pas l'IA forte. La durée estimée de chaque mode MUST être affichée au lancement. Lancée sans mode, la commande s'arrête et liste les modes avec leur durée estimée.

#### Scenario: Mode rapide
- **WHEN** un guide est lancé en mode rapide
- **THEN** il se termine en quelques minutes, avec l'IA rapide seule et des volumes réduits indiqués dans la Méthode

#### Scenario: Mode absent
- **WHEN** `guide` est lancé sans `--mode`
- **THEN** la commande s'arrête et affiche les trois modes avec leur durée estimée
