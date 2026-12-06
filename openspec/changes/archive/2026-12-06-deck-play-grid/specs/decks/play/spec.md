# Spec Delta

## MODIFIED Requirements

### Requirement: Accès au mode Play
Chaque vue d'un deck MUST proposer un bouton « Play » qui remplace le contenu de la page par la table de jeu du deck : mes decks (éditeur), page d'un deck méta, page d'un starter deck, page d'un deck partagé par lien. Le bouton MUST fonctionner pour un visiteur non connecté. Un deck sans carte connue du catalogue MUST désactiver le bouton. « Quitter le mode Play » MUST rendre la page du deck dans l'état où elle était.

#### Scenario: Visiteur sur un deck méta
- **WHEN** un visiteur non connecté ouvre un deck méta et appuie sur « Play »
- **THEN** la page montre la table de jeu avec toutes les cartes du deck

#### Scenario: Retour à l'éditeur
- **WHEN** j'ai ouvert la table de jeu depuis mon deck après avoir tapé une recherche, puis j'appuie sur « Quitter le mode Play »
- **THEN** l'éditeur réapparaît avec la même recherche et le même deck

#### Scenario: Deck vide
- **WHEN** mon deck ne contient aucune carte
- **THEN** le bouton « Play » est désactivé

#### Scenario: Catalogue indisponible
- **WHEN** le catalogue des cartes ne peut pas être chargé (hors ligne sans cache)
- **THEN** un message d'erreur traduit s'affiche et la page du deck reste affichée

### Requirement: Bascule de langue
La table de jeu MUST afficher un bouton de bascule entre les deux langues de la paire, qui change la langue de toutes les cartes de la grille et de la fiche ouverte. Elle MUST s'ouvrir dans la première langue de la paire. La touche « L » MUST aussi basculer.

#### Scenario: Bascule anglais vers français
- **WHEN** la paire est anglais ↔ français, la langue active est l'anglais et j'appuie sur la bascule
- **THEN** toutes les cartes de la grille s'affichent en français et la bascule indique le français comme langue active

### Requirement: Texte et image selon la langue
Pour une langue donnée, le mode Play MUST montrer le nom, l'image et l'effet de l'impression officielle dans cette langue si elle existe ; sinon l'image et le nom anglais avec la traduction du site du texte d'effet si elle est à jour ; sinon le texte anglais avec la mention « texte anglais ». Une traduction du site MUST porter la mention « traduction du site ».

#### Scenario: Impression française officielle
- **WHEN** la langue active est le français et la carte a une impression française
- **THEN** l'image, le nom et l'effet de l'impression française s'affichent

#### Scenario: Traduction du site
- **WHEN** la langue active est l'allemand et la carte a une traduction allemande à jour de son effet
- **THEN** l'image et le nom anglais s'affichent avec l'effet traduit et la mention « traduction du site »

#### Scenario: Aucune version dans la langue
- **WHEN** la langue active est le français et la carte n'a ni impression française ni traduction
- **THEN** l'effet anglais s'affiche avec la mention « texte anglais »

### Requirement: Paire de langues réglable
Le mode Play MUST permettre de choisir les deux langues de la paire parmi les langues du site (anglais, français, allemand, espagnol, italien), deux langues différentes. La paire MUST être mémorisée sur l'appareil et valoir pour tous les decks ; par défaut anglais ↔ français. Une valeur mémorisée invalide MUST revenir à la valeur par défaut.

#### Scenario: Choix espagnol ↔ anglais
- **WHEN** je règle la paire sur espagnol et anglais puis ouvre le mode Play d'un autre deck
- **THEN** la table de jeu s'ouvre en espagnol et la bascule propose l'anglais

#### Scenario: Deux fois la même langue
- **WHEN** je choisis le français comme seconde langue alors que la première est le français
- **THEN** la première langue prend l'ancienne valeur de la seconde, et la paire reste composée de deux langues différentes

#### Scenario: Préférence corrompue
- **WHEN** la paire mémorisée sur l'appareil est illisible ou contient une langue inconnue
- **THEN** la paire anglais ↔ français est utilisée

## ADDED Requirements

### Requirement: Grille du deck
La table de jeu MUST montrer toutes les cartes connues du deck en même temps, une image par carte distincte avec son nombre d'exemplaires (« ×3 »), en images assez grandes pour lire l'effet imprimé. Les cartes MUST être rangées en sections Legends, unités, Gear, programmes puis autres, chacune triée par coût, couleur puis nom. Les cartes inconnues du catalogue MUST être ignorées.

#### Scenario: Carte en trois exemplaires
- **WHEN** le deck contient 3 exemplaires d'une unité
- **THEN** l'unité apparaît une seule fois dans la section des unités, marquée « ×3 »

#### Scenario: Tri dans une section
- **WHEN** le deck contient deux unités de coût 3 et 1
- **THEN** l'unité de coût 1 précède celle de coût 3

### Requirement: Effet lisible dans la langue active
Quand l'image d'une carte n'est pas dans la langue active (traduction du site ou texte anglais à défaut), la grille MUST écrire sous l'image l'effet dans la langue active avec sa mention.

#### Scenario: Grille en allemand
- **WHEN** la langue active est l'allemand et une carte a une traduction du site
- **THEN** sous son image anglaise s'affichent l'effet allemand et la mention « traduction du site »

#### Scenario: Grille en français officiel
- **WHEN** la langue active est le français et la carte a une impression française
- **THEN** seule l'image française s'affiche, sans texte en dessous

### Requirement: Fiche de jeu d'une carte
Un clic sur une carte de la grille MUST ouvrir sa fiche de jeu : grande image, nom, effet dans la langue active, type, couleur, coût, Power, RAM, mots-clés, tags et nombre d'exemplaires, puis la FAQ officielle de la carte et celle de ses mots-clés (en anglais, mentionné). Les flèches, le clavier et le glissement MUST passer à la carte voisine dans l'ordre de la grille ; Échap ou « Fermer » MUST fermer la fiche et rendre le focus à la carte.

#### Scenario: Carte avec FAQ
- **WHEN** j'ouvre la fiche d'une carte qui a des questions dans la FAQ officielle
- **THEN** ces questions et leurs réponses s'affichent sous ses caractéristiques

#### Scenario: Carte voisine
- **WHEN** la fiche de la 4e carte de la grille est ouverte et j'appuie sur la flèche droite
- **THEN** la fiche de la 5e carte s'affiche

#### Scenario: Fermeture
- **WHEN** j'appuie sur Échap dans la fiche
- **THEN** la fiche se ferme, la grille reste affichée et le focus revient sur la carte

## REMOVED Requirements

### Requirement: Une carte à la fois, ordre fixe
**Reason**: La visionneuse carte par carte est remplacée par la grille du deck.
**Migration**: « Grille du deck » (ordre et exemplaires) et « Fiche de jeu d'une carte » (navigation entre cartes).

### Requirement: Contenu d'une carte
**Reason**: Le contenu détaillé passe dans la fiche de jeu ouverte au clic.
**Migration**: « Fiche de jeu d'une carte ».

### Requirement: Navigation
**Reason**: Plus de visionneuse plein écran ; la navigation entre cartes se fait dans la fiche de jeu.
**Migration**: « Fiche de jeu d'une carte ».
