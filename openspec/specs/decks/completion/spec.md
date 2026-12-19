# decks/completion Specification

## Purpose
TBD - created by archiving change improve-site-and-app. Update Purpose after archive.

## Requirements

### Requirement: Cartes manquantes d'un deck
Pour chaque deck, l'application MUST afficher, en comparant le deck à la collection de l'utilisateur, le nombre d'exemplaires possédés sur le total, la liste des cartes manquantes avec leur quantité manquante, et le coût des manquantes calculé au prix de marché du tirage le moins cher de chaque carte. Tous les tirages d'une carte comptent comme possession. Une carte sans aucun prix MUST être signalée « sans prix » et exclue du coût.

#### Scenario: Deck incomplet
- **WHEN** un deck demande 3 exemplaires d'une carte et que la collection en contient 1, tous tirages confondus
- **THEN** la carte apparaît dans les manquantes avec « ×2 » et son coût est 2 fois le prix du tirage le moins cher

#### Scenario: Deck complet
- **WHEN** la collection contient tous les exemplaires du deck
- **THEN** l'application indique que le deck est complet et n'affiche aucun coût manquant

### Requirement: Ajout des manquantes à la liste de souhaits
L'écran d'un deck incomplet MUST proposer une action qui ajoute à la liste de souhaits, en une seule opération, le tirage le moins cher de chaque carte manquante, ou le premier tirage de la carte si aucun n'a de prix. Un tirage déjà présent dans la liste de souhaits MUST être conservé tel quel, avec son prix cible et ses notes. Après l'action, l'application MUST indiquer combien de cartes ont été ajoutées et combien y étaient déjà.

#### Scenario: Ajout en un clic
- **WHEN** un deck a 4 cartes manquantes, dont une déjà dans la liste de souhaits, et que l'utilisateur lance l'action
- **THEN** 3 tirages sont ajoutés à la liste de souhaits et l'application affiche « 3 ajoutées, 1 déjà présente »

#### Scenario: Cible existante préservée
- **WHEN** le tirage le moins cher d'une carte manquante est déjà dans la liste de souhaits avec un prix cible
- **THEN** son prix cible et ses notes ne changent pas

#### Scenario: Échec
- **WHEN** l'ajout échoue (réseau, session expirée)
- **THEN** aucune ligne n'est ajoutée partiellement et un message d'erreur s'affiche

### Requirement: État de complétion dans la liste des decks
Chaque deck de la liste des decks MUST afficher son état de complétion : « complet » ou le nombre d'exemplaires manquants, une barre de complétion (exemplaires possédés / total) et un visuel grisé en proportion de la part manquante (0 % manquant : en couleur ; 100 % manquant : entièrement gris).

#### Scenario: Liste des decks
- **WHEN** l'utilisateur ouvre la liste de ses decks
- **THEN** chaque deck montre « complet » ou « N manquantes »

#### Scenario: Barre et grisé
- **WHEN** un deck de 40 exemplaires en a 10 possédés
- **THEN** sa barre indique 25 % et son visuel est grisé à 75 %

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
