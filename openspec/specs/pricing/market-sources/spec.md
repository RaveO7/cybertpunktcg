# pricing/market-sources Specification

## Purpose
Importe chaque jour les prix de marché des cartes depuis plusieurs sources (Cardmarket en €, TCGplayer en $), ainsi que les taux de change de la BCE, pour afficher à chacun le prix de son marché dans sa monnaie.

## Requirements

### Requirement: Import quotidien des prix TCGplayer
Chaque jour, l'import des prix MUST récupérer les prix de marché TCGplayer du jeu (données publiques republiées par TCGCSV) et les enregistrer en dollars, comme une source distincte de Cardmarket, sans modifier les prix Cardmarket. L'import MUST ne jamais parcourir le site TCGplayer lui-même.

#### Scenario: Import réussi
- **WHEN** l'import quotidien s'exécute et que TCGCSV répond
- **THEN** chaque impression reconnue a un prix TCGplayer en USD daté du jour
- **AND** les prix Cardmarket restent inchangés

#### Scenario: TCGCSV indisponible
- **WHEN** TCGCSV ne répond pas ou renvoie des données invalides
- **THEN** l'import Cardmarket se fait normalement
- **AND** l'erreur est signalée au suivi des erreurs
- **AND** les derniers prix TCGplayer connus sont conservés

### Requirement: Correspondance des produits TCGplayer
Un produit TCGplayer MUST être associé à une impression par son extension, son numéro de carte et son nom. Les prix d'une impression anglaise MUST aussi valoir pour ses jumeaux de langue, comme pour Cardmarket. Le prix retenu MUST être celui de la finition normale, ou celui de la seule finition vendue quand il n'y en a qu'une. Un produit qui ne correspond à aucune impression MUST être ignoré.

#### Scenario: Carte vendue en normal et en foil
- **WHEN** un produit a un prix « Normal » et un prix « Foil »
- **THEN** l'impression reçoit le prix « Normal »

#### Scenario: Carte vendue seulement en foil
- **WHEN** un produit n'a qu'un prix « Foil »
- **THEN** l'impression reçoit ce prix

#### Scenario: Produit scellé ou inconnu
- **WHEN** un produit n'a pas de numéro de carte ou ne correspond à aucune impression
- **THEN** il n'est rattaché à aucune impression et l'import continue

### Requirement: Historique quotidien des prix TCGplayer
L'import MUST conserver un point d'historique par jour et par impression pour le prix TCGplayer, et garder le prix précédent pour les flèches de hausse et de baisse, comme pour Cardmarket. L'historique TCGplayer commence au premier import.

#### Scenario: Deux imports sur deux jours
- **WHEN** le prix TCGplayer d'une impression passe de 1,00 $ à 1,20 $ entre deux jours
- **THEN** l'historique contient un point par jour
- **AND** le prix précédent vaut 1,00 $

### Requirement: Taux de change de la BCE
Chaque jour, l'import MUST enregistrer les taux de référence de la BCE pour USD et GBP (unités pour 1 €), un par jour ouvré. Le premier import MUST remonter au 1er janvier 2026. Le taux d'un jour sans cotation (week-end, jour férié) MUST être celui du dernier jour coté avant lui.

#### Scenario: Conversion un samedi
- **WHEN** un montant doit être converti au taux d'un samedi
- **THEN** le taux du vendredi précédent est utilisé

#### Scenario: BCE indisponible
- **WHEN** le site de la BCE ne répond pas
- **THEN** l'import des prix se fait quand même
- **AND** les derniers taux connus restent utilisés
