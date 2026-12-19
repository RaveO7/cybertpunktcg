# collection/investment Specification

## Purpose
Montre ce que la collection a coûté, ce qu'elle vaut et la plus-value, carte par carte et au total, dans la monnaie d'affichage de l'utilisateur, quelle que soit la devise de ses achats.

## Requirements

### Requirement: Achats convertis au taux du jour de l'achat
Un prix d'achat dans une autre devise que la monnaie d'affichage MUST être converti au taux de la BCE du jour de l'achat, ou du jour de l'ajout à la collection si la date d'achat est inconnue. Le montant saisi et sa devise MUST rester enregistrés tels quels.

#### Scenario: Achat en dollars affiché en euros
- **WHEN** une carte a été achetée 11,00 $ un jour où 1 € valait 1,10 $ et que la monnaie d'affichage est l'€
- **THEN** son prix d'achat affiché est 10,00 €

#### Scenario: Achat dans la monnaie d'affichage
- **WHEN** une carte a été achetée 5,00 £ et que la monnaie d'affichage est la £
- **THEN** son prix d'achat affiché est 5,00 £, sans conversion

### Requirement: Plus-value dans la monnaie d'affichage
La valeur actuelle d'une carte MUST être son prix dans la monnaie d'affichage (règle de prix de la monnaie d'affichage). La plus-value MUST être la valeur actuelle moins le prix d'achat converti, pour tous les achats qui ont un prix, quelle que soit leur devise. Les totaux MUST additionner ces montants dans la monnaie d'affichage.

#### Scenario: Achat en dollars, affichage en euros
- **WHEN** une carte achetée 11,00 $ (soit 10,00 € au taux du jour d'achat) vaut aujourd'hui 12,00 € sur Cardmarket et que la monnaie d'affichage est l'€
- **THEN** sa plus-value est de 2,00 €

#### Scenario: Achat sans prix
- **WHEN** une carte de la collection n'a pas de prix d'achat
- **THEN** elle compte dans la valeur totale mais pas dans la plus-value

### Requirement: Courbe de valeur dans la monnaie d'affichage
La courbe de valeur de la collection MUST être calculée dans la monnaie d'affichage : chaque jour, le prix de chaque carte suit la règle de prix de la monnaie, avec le taux de ce jour. Changer de monnaie MUST recalculer la courbe.

#### Scenario: Courbe en dollars avant l'historique TCGplayer
- **WHEN** la monnaie d'affichage est le $ et qu'un jour de la courbe est antérieur au premier import TCGplayer
- **THEN** la valeur de ce jour est le prix Cardmarket converti au taux de ce jour
