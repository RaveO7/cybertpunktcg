# pricing/marketplace-links Specification

## Purpose
Propose sur la fiche d'une carte des liens vers les sites où l'acheter, adaptés au marché de l'utilisateur, en signalant ceux qui sont affiliés.

## Requirements

### Requirement: Lien TCGplayer pour la monnaie dollar
Quand la monnaie d'affichage est le $, les liens d'achat MUST proposer TCGplayer à la place de CardNexus, en pointant vers la fiche du produit TCGplayer s'il est connu, sinon vers la recherche de la carte dans le jeu Cyberpunk TCG. Pour € et £, les liens MUST rester ceux d'aujourd'hui.

#### Scenario: Utilisateur en dollars
- **WHEN** un utilisateur dont la monnaie est le $ ouvre les liens d'achat d'une carte
- **THEN** il voit TCGplayer et ne voit pas CardNexus

#### Scenario: Cartes manquantes d'un deck en dollars
- **WHEN** un utilisateur dont la monnaie est le $ clique « Acheter les cartes manquantes » sur un deck
- **THEN** le panier TCGplayer (Mass Entry, jeu Cyberpunk TCG) s'ouvre avec la liste des cartes manquantes et leurs quantités, au lieu du Cart Wizard CardNexus

#### Scenario: Utilisateur en euros
- **WHEN** un utilisateur dont la monnaie est l'€ ouvre les liens d'achat d'une carte
- **THEN** il voit CardNexus et ne voit pas TCGplayer

### Requirement: Affiliation TCGplayer
Quand un identifiant de partenaire TCGplayer est configuré, le lien TCGplayer MUST passer par le lien d'affiliation et être marqué comme lien sponsorisé. Sans identifiant, le lien MUST être direct et non marqué.

#### Scenario: Identifiant configuré
- **WHEN** l'identifiant de partenaire TCGplayer est configuré
- **THEN** le lien TCGplayer porte l'affiliation et l'attribut sponsorisé

#### Scenario: Identifiant absent
- **WHEN** aucun identifiant n'est configuré
- **THEN** le lien TCGplayer mène directement au site, sans attribut sponsorisé
