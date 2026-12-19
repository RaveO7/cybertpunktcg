# Spec Delta

## ADDED Requirements

### Requirement: Achat depuis la fiche d'une carte
La fiche publique d'une carte MUST proposer un bouton « Acheter » à côté de l'action de suivi en collection. Il mène au lien d'achat CardNexus de l'impression dont le prix est affiché sur la fiche, ou de l'impression principale si aucune n'a de prix. Le bouton MUST être présent dans le HTML initial, sans JavaScript.

#### Scenario: Carte cotée
- **WHEN** un visiteur ouvre la fiche d'une carte dont le prix affiché vient d'une impression reliée au produit Cardmarket 812345
- **THEN** le bouton « Acheter » mène au lien d'achat CardNexus du produit 812345

#### Scenario: Carte sans prix
- **WHEN** aucune impression de la carte n'a de prix
- **THEN** le bouton « Acheter » mène au lien d'achat de l'impression principale (recherche par nom)

### Requirement: Achat par impression
Chaque ligne du tableau des impressions de la fiche MUST proposer un lien d'achat CardNexus propre à cette impression, avec un nom accessible qui précise l'extension, le numéro et la langue.

#### Scenario: Deux impressions
- **WHEN** la carte a une impression anglaise (produit 812345) et une française (produit 812346)
- **THEN** chaque ligne du tableau a son lien d'achat vers son propre produit
