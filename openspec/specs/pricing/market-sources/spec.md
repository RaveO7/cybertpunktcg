# pricing/market-sources Specification

## Purpose
Importe chaque jour les prix de marché des cartes depuis plusieurs sources (Cardmarket en €, TCGplayer en $, annonces CardNexus en €), ainsi que les taux de change de la BCE, pour afficher à chacun le prix de son marché dans sa monnaie.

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

### Requirement: Import quotidien du prix CardNexus
Quand la clé `CARDNEXUS_API_KEY` est configurée, l'import quotidien MUST enregistrer en euros l'annonce CardNexus la moins chère des vendeurs européens pour chaque impression, dans la langue de cette impression, tous états confondus. Une impression MUST être reliée à un produit CardNexus par son id Cardmarket. Ce prix MUST rester une source distincte, qui n'entre ni dans le prix du marché ni dans l'historique. La clé MUST n'être envoyée qu'à l'API CardNexus et n'apparaître ni dans le navigateur ni dans les journaux.

#### Scenario: Annonces dans une seule langue
- **WHEN** un produit n'a que des annonces en anglais
- **THEN** l'impression anglaise reçoit le prix le plus bas
- **AND** l'impression française n'a pas de prix CardNexus

#### Scenario: Plus aucune annonce
- **WHEN** une impression reliée n'a plus d'annonce
- **THEN** son prix CardNexus est retiré

#### Scenario: CardNexus indisponible
- **WHEN** l'API refuse la demande ou qu'aucun produit n'est relié
- **THEN** l'erreur est signalée et les derniers prix CardNexus connus sont conservés
- **AND** les autres sources sont importées normalement

### Requirement: Affichage du prix CardNexus
Le bloc « Acheter » de la fenêtre d'une carte MUST afficher le prix CardNexus de l'impression avec le jour de son relevé, quand il est connu et que le lien mène à CardNexus. Sans prix, il MUST inviter à le consulter sur le site, sans afficher de montant.

#### Scenario: Prix connu
- **WHEN** un utilisateur en euros ouvre une impression dont le prix CardNexus vaut 1,20 €
- **THEN** le bloc affiche « Dès 1,20 € » et la date du relevé
