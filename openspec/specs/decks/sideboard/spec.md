# decks/sideboard Specification

## Purpose
Permet de préparer, avec chaque deck, le sideboard de 7 cartes autorisé en tournoi : ces cartes sont échangées avec celles du deck entre deux parties.

## Requirements

### Requirement: Taille et contenu du sideboard
Chaque deck MUST pouvoir avoir un sideboard d'au plus 7 exemplaires, vide par défaut. Une Legend MUST être refusée dans le sideboard. Le serveur MUST rejeter un enregistrement qui dépasse 7 exemplaires ou qui contient une Legend, avec un message traduit.

#### Scenario: Huitième exemplaire refusé
- **WHEN** le sideboard contient déjà 7 exemplaires et que l'utilisateur veut en ajouter un
- **THEN** l'ajout est impossible et la raison « sideboard complet » est indiquée

#### Scenario: Legend refusée
- **WHEN** l'utilisateur veut ajouter une Legend au sideboard
- **THEN** l'ajout est impossible et la raison est indiquée

#### Scenario: Requête invalide
- **WHEN** une requête d'enregistrement envoie 8 exemplaires de sideboard ou une Legend dans le sideboard
- **THEN** le serveur répond par une erreur 400 et le deck n'est pas modifié

### Requirement: Exemplaires par carte, deck et sideboard confondus
Une carte MUST compter au plus 3 exemplaires au total, deck principal et sideboard réunis. L'éditeur MUST refuser l'ajout d'un exemplaire au-delà, dans le deck comme dans le sideboard. Un deck qui dépasse quand même (import, ancien deck) MUST être signalé non valide, avec le total de la carte.

#### Scenario: Ajout au sideboard au-delà du total
- **WHEN** une carte a 2 exemplaires dans le deck et 1 dans le sideboard
- **THEN** l'éditeur refuse un exemplaire de plus dans le deck et dans le sideboard

#### Scenario: Deck importé qui dépasse
- **WHEN** un deck contient 3 exemplaires d'une carte dans le deck et 1 dans le sideboard
- **THEN** le deck est affiché non valide avec le problème « 4 exemplaires » pour cette carte

### Requirement: Validité et sideboard
La taille du deck principal (40 à 50 cartes hors Legends) et le nombre de Legends MUST être calculés sans le sideboard. Une carte non légale dans le sideboard MUST rendre le deck non valide.

#### Scenario: Sideboard hors du compte
- **WHEN** un deck a 3 Legends, 40 cartes principales légales et 7 cartes de sideboard légales
- **THEN** le deck est valide et compte 40 cartes principales

### Requirement: Édition du sideboard
L'éditeur MUST afficher le sideboard dans un panneau à part, sous le deck principal, avec le nombre d'exemplaires sur 7. Depuis la fiche d'une carte, l'utilisateur MUST pouvoir ajouter ou retirer des exemplaires au sideboard. Depuis le panneau, il MUST pouvoir modifier leur quantité. Les modifications MUST être enregistrées automatiquement comme celles du deck, sur ordinateur et sur téléphone.

#### Scenario: Ajout depuis la fiche
- **WHEN** l'utilisateur ouvre la fiche d'une carte non-Legend et choisit d'en ajouter un exemplaire au sideboard
- **THEN** la carte apparaît dans le panneau Sideboard, le compteur passe à « 1/7 » et le deck est enregistré

#### Scenario: Retrait depuis le panneau
- **WHEN** l'utilisateur retire le dernier exemplaire d'une carte du sideboard
- **THEN** la carte disparaît du panneau

### Requirement: Sideboard dans l'export et l'import texte
L'export texte MUST lister le deck, puis, si le sideboard n'est pas vide, une ligne vide, l'en-tête `Sideboard:` et les cartes du sideboard dans le même format. L'import MUST placer dans le sideboard les lignes qui suivent un en-tête `Sideboard`, `Side` ou `Réserve` (avec ou sans « : », sans tenir compte de la casse), et MUST remplacer à la fois le deck et le sideboard.

#### Scenario: Aller-retour
- **WHEN** l'utilisateur exporte un deck avec sideboard puis importe ce texte dans un autre deck
- **THEN** l'autre deck a le même deck principal et le même sideboard

#### Scenario: Texte sans sideboard
- **WHEN** l'utilisateur importe une liste sans en-tête de sideboard
- **THEN** toutes les cartes vont dans le deck principal et le sideboard est vidé

### Requirement: Cartes manquantes du sideboard
Le récapitulatif MUST afficher à part, avec un libellé « Sideboard » et une couleur qui le distinguent du deck, les exemplaires manquants du sideboard et leur coût. Un exemplaire possédé MUST compter d'abord pour le deck principal, puis pour le sideboard. La copie de la liste des manquantes et leur ajout à la liste de souhaits MUST inclure celles du sideboard. Les chiffres du deck principal et la complétion de la liste des decks MUST ignorer le sideboard.

#### Scenario: Possession partagée
- **WHEN** l'utilisateur possède 2 exemplaires d'une carte présente 2 fois dans le deck et 1 fois dans le sideboard
- **THEN** le deck principal est complet pour cette carte et le sideboard en signale 1 manquante

#### Scenario: Liste de souhaits
- **WHEN** seules des cartes du sideboard manquent et que l'utilisateur ajoute les manquantes à sa liste de souhaits
- **THEN** ces cartes sont ajoutées à la liste de souhaits

### Requirement: Sideboard dans la vue d'un deck
La vue d'un deck (deck de l'utilisateur hors modification, deck méta, starter deck) MUST toujours montrer une section Sideboard après le deck principal, avec le nombre d'exemplaires sur 7 et une place vide par exemplaire manquant pour atteindre 7.

#### Scenario: Deck sans sideboard
- **WHEN** l'utilisateur ouvre un deck dont le sideboard est vide
- **THEN** la section Sideboard affiche « 0/7 » et 7 places vides

### Requirement: Sideboard des decks méta
L'import des decks méta MUST garder le sideboard publié avec chaque liste (paramètre `sideboard` du lien « Open in deck builder » de cyberpunk-tcg-sim.online, sections marquées sideboard sur lesjoueursdudimanche.fr), à part du deck principal. Deux listes au même deck principal mais au sideboard différent MUST être deux decks. La complétion et le mode Play d'un deck méta MUST ignorer son sideboard ; « Copier dans mes decks » MUST copier deck et sideboard.

#### Scenario: Deck LJD avec sideboard
- **WHEN** la page d'un trio LJD liste 43 cartes de deck et 7 de sideboard
- **THEN** la page du deck méta montre les 43 cartes par type et les 7 dans la section Sideboard

### Requirement: Mode Play sans sideboard
Le mode Play MUST ne montrer que le deck principal (Legends comprises), jamais le sideboard.

#### Scenario: Partie
- **WHEN** l'utilisateur lance le mode Play d'un deck qui a un sideboard
- **THEN** aucune carte du sideboard n'apparaît sur la table
