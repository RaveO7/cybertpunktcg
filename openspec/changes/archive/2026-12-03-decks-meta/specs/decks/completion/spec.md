## MODIFIED Requirements

### Requirement: État de complétion dans la liste des decks
Chaque deck de la liste des decks MUST afficher son état de complétion : « complet » ou le nombre d'exemplaires manquants, une barre de complétion (exemplaires possédés / total) et un visuel grisé en proportion de la part manquante (0 % manquant : en couleur ; 100 % manquant : entièrement gris).

#### Scenario: Liste des decks
- **WHEN** l'utilisateur ouvre la liste de ses decks
- **THEN** chaque deck montre « complet » ou « N manquantes »

#### Scenario: Barre et grisé
- **WHEN** un deck de 40 exemplaires en a 10 possédés
- **THEN** sa barre indique 25 % et son visuel est grisé à 75 %
