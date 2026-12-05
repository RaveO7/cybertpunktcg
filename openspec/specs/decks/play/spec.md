# decks/play Specification

## Purpose
Mode Play d'un deck : passer en revue ses cartes une à une, en grand avec leur effet, et basculer rapidement entre deux langues choisies par le joueur.

## Requirements

### Requirement: Accès au mode Play
Chaque vue d'un deck MUST proposer un bouton « Play » qui ouvre la visionneuse plein écran sur la première carte : mes decks (éditeur), page d'un deck méta, page d'un starter deck, page d'un deck partagé par lien. Le bouton MUST fonctionner pour un visiteur non connecté. Un deck sans carte connue du catalogue MUST désactiver le bouton.

#### Scenario: Visiteur sur un deck méta
- **WHEN** un visiteur non connecté ouvre un deck méta et appuie sur « Play »
- **THEN** la visionneuse s'ouvre sur la première carte du deck

#### Scenario: Deck vide
- **WHEN** mon deck ne contient aucune carte
- **THEN** le bouton « Play » est désactivé

#### Scenario: Catalogue indisponible
- **WHEN** le catalogue des cartes ne peut pas être chargé (hors ligne sans cache)
- **THEN** un message d'erreur traduit s'affiche et la visionneuse ne s'ouvre pas

### Requirement: Une carte à la fois, ordre fixe
La visionneuse MUST montrer chaque carte distincte du deck une seule fois, avec son nombre d'exemplaires (« ×3 ») et sa position (« 4 / 22 »). L'ordre MUST être : Legends, puis unités, équipements, programmes, autres types ; à type égal, coût croissant, couleur puis nom (ordre des listes de deck du site). Les cartes inconnues du catalogue MUST être ignorées.

#### Scenario: Carte en trois exemplaires
- **WHEN** le deck contient 3 exemplaires d'une unité
- **THEN** elle apparaît une seule fois, marquée « ×3 »

#### Scenario: Ordre des cartes
- **WHEN** le deck contient une Legend, un programme de coût 2 et deux unités de coût 1 et 3
- **THEN** l'ordre est la Legend, l'unité de coût 1, l'unité de coût 3, puis le programme

### Requirement: Contenu d'une carte
Pour la carte courante, la visionneuse MUST afficher en grand l'image de la carte dans la langue active, son nom, son type, son coût, sa puissance et sa RAM quand ils existent, et son texte d'effet mis en forme comme sur la fiche carte.

#### Scenario: Unité avec effet
- **WHEN** la carte courante est une unité avec coût, puissance et effet
- **THEN** l'image, le nom, le coût, la puissance et l'effet sont visibles sans défilement sur ordinateur

### Requirement: Navigation
La visionneuse MUST permettre de passer à la carte suivante ou précédente par des boutons, par les flèches gauche/droite du clavier et par un glissement horizontal sur écran tactile. Les boutons MUST être désactivés à la première et à la dernière carte. Échap ou le bouton « Fermer » MUST fermer la visionneuse et rendre le focus au bouton « Play ».

#### Scenario: Glissement sur téléphone
- **WHEN** je glisse vers la gauche sur la carte 4 / 22
- **THEN** la carte 5 / 22 s'affiche

#### Scenario: Dernière carte
- **WHEN** la carte courante est la dernière
- **THEN** le bouton « suivante » est désactivé et la flèche droite ne fait rien

#### Scenario: Fermeture au clavier
- **WHEN** j'appuie sur Échap
- **THEN** la visionneuse se ferme et le focus revient sur « Play »

### Requirement: Bascule de langue
La visionneuse MUST afficher un bouton de bascule entre les deux langues de la paire, qui change la langue active de toutes les cartes sans quitter la carte courante. Elle MUST s'ouvrir dans la première langue de la paire. La touche « L » MUST aussi basculer.

#### Scenario: Bascule anglais vers français
- **WHEN** la paire est anglais ↔ français, la langue active est l'anglais et j'appuie sur la bascule
- **THEN** la même carte s'affiche en français et la bascule indique le français comme langue active

### Requirement: Texte et image selon la langue
Pour une langue donnée, la visionneuse MUST montrer le nom, l'image et l'effet de l'impression officielle dans cette langue si elle existe ; sinon l'image et le nom anglais avec la traduction du site du texte d'effet si elle est à jour ; sinon le texte anglais avec la mention « texte anglais ». Une traduction du site MUST porter la mention « traduction du site ».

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
La visionneuse MUST permettre de choisir les deux langues de la paire parmi les langues du site (anglais, français, allemand, espagnol, italien), deux langues différentes. La paire MUST être mémorisée sur l'appareil et valoir pour tous les decks ; par défaut anglais ↔ français. Une valeur mémorisée invalide MUST revenir à la valeur par défaut.

#### Scenario: Choix espagnol ↔ anglais
- **WHEN** je règle la paire sur espagnol et anglais puis rouvre le mode Play d'un autre deck
- **THEN** la visionneuse s'ouvre en espagnol et la bascule propose l'anglais

#### Scenario: Deux fois la même langue
- **WHEN** je choisis le français comme seconde langue alors que la première est le français
- **THEN** la première langue prend l'ancienne valeur de la seconde, et la paire reste composée de deux langues différentes

#### Scenario: Préférence corrompue
- **WHEN** la paire mémorisée sur l'appareil est illisible ou contient une langue inconnue
- **THEN** la paire anglais ↔ français est utilisée
