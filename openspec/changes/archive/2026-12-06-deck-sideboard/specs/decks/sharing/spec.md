# Spec Delta

## MODIFIED Requirements

### Requirement: Page publique du deck
La page d'un lien actif MUST être consultable sans compte, dans la langue de l'adresse, et montrer : le nom du deck, le nom d'affichage du propriétaire, les Legends puis les autres cartes avec leurs quantités, groupées par type, le sideboard s'il n'est pas vide (avec son nombre d'exemplaires), la validité du deck (légal, ou liste des problèmes), le nombre total de cartes du deck principal et le prix indicatif du deck complet. Elle MUST permettre de copier la liste texte du deck dans le même format que l'export existant, sideboard compris. Elle MUST être rendue côté serveur et refléter l'état actuel du deck.

#### Scenario: Visiteur sans compte
- **WHEN** un visiteur non connecté ouvre un lien de deck actif
- **THEN** il voit la liste du deck et sa validité, sans écran de connexion

#### Scenario: Deck modifié
- **WHEN** le propriétaire ajoute une carte au deck après avoir partagé le lien
- **THEN** la page du lien montre la carte ajoutée au prochain chargement

#### Scenario: Sideboard affiché
- **WHEN** un visiteur ouvre le lien d'un deck dont le sideboard contient 7 exemplaires
- **THEN** la page montre une section « Sideboard · 7 » après les cartes du deck, et la liste copiée contient la section `Sideboard:`

### Requirement: Importer un deck partagé
Un utilisateur connecté qui consulte un deck partagé MUST pouvoir le copier dans ses propres decks en un clic. La copie est un deck indépendant, sideboard compris, et l'original n'est pas modifié. Un visiteur non connecté MUST être dirigé vers la connexion, puis revenir à la page.

#### Scenario: Copie
- **WHEN** un utilisateur connecté choisit « Copier dans mes decks »
- **THEN** un nouveau deck du même nom avec les mêmes cartes et le même sideboard apparaît dans ses decks
