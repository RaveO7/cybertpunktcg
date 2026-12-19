# Spec Delta

## ADDED Requirements

### Requirement: Achat des cartes manquantes sur CardNexus
La fiche d'un deck incomplet MUST proposer un bouton « Acheter les cartes manquantes ». Avec l'identifiant partenaire, il ouvre dans un nouvel onglet le Cart Wizard de CardNexus avec chaque carte manquante du deck et du sideboard, dans sa quantité manquante, au tirage le moins cher (celui du calcul des manquantes). Le bouton MUST être absent quand le deck est complet.

#### Scenario: Deck incomplet, identifiant configuré
- **WHEN** il manque 3 exemplaires d'une carte et 1 d'une autre, et l'utilisateur clique « Acheter les cartes manquantes »
- **THEN** un nouvel onglet ouvre le Cart Wizard de CardNexus avec ces 4 exemplaires déjà sélectionnés

#### Scenario: Deck complet
- **WHEN** l'utilisateur possède toutes les cartes du deck et du sideboard
- **THEN** le bouton « Acheter les cartes manquantes » n'est pas affiché

### Requirement: Cartes manquantes hors panier
Quand des cartes manquantes n'ont pas d'id Cardmarket, ou dépassent la limite du panier CardNexus, la fiche MUST indiquer à côté du bouton combien d'exemplaires ne seront pas dans le panier. Si aucune carte manquante n'a d'id Cardmarket, le bouton MUST suivre le repli sans identifiant partenaire.

#### Scenario: Une carte sans id
- **WHEN** 2 exemplaires manquants appartiennent à une carte jamais cotée
- **THEN** la fiche indique que 2 exemplaires sont à chercher à la main sur CardNexus

### Requirement: Repli sans identifiant partenaire
Sans identifiant partenaire, le bouton MUST copier dans le presse-papiers la liste des manquantes (une ligne « quantité nom » par carte, format accepté par l'import texte du Cart Wizard), ouvrir la page Cart Wizard de CardNexus dans un nouvel onglet et afficher un message qui invite à coller la liste. Si la copie échoue, le message MUST le dire.

#### Scenario: Copie réussie
- **WHEN** l'identifiant partenaire n'est pas configuré et l'utilisateur clique le bouton
- **THEN** la liste est copiée, `https://cardnexus.com/cart-wizard` s'ouvre et un message invite à la coller dans le Cart Wizard

#### Scenario: Copie refusée par le navigateur
- **WHEN** le navigateur refuse l'accès au presse-papiers
- **THEN** le message indique que la copie a échoué
