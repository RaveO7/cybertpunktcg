# catalog/public-cards Specification

## Purpose
Rendre le catalogue des cartes Cyberpunk TCG consultable sans compte, avec une page par carte, pour que les joueurs qui cherchent une carte trouvent le site et découvrent la gestion de collection.

## Requirements

### Requirement: Catalogue public
Une page publique, consultable sans compte et rendue côté serveur, MUST lister toutes les cartes de jeu actives (hors produits scellés), regroupées par type, avec leur image, leur nom dans la langue de la page et un lien vers leur fiche. Le contenu de la liste MUST être présent dans le HTML initial, sans dépendre de JavaScript. La liste MUST être accessible depuis le pied de page de toutes les pages et depuis le fil d'Ariane de chaque fiche.

#### Scenario: Visiteur sans compte
- **WHEN** un visiteur non connecté ouvre `/fr/cartes`
- **THEN** il voit toutes les cartes de jeu, regroupées par type, sans écran de connexion

#### Scenario: Produit scellé
- **WHEN** le catalogue est affiché
- **THEN** aucun booster, display ni deck scellé n'y figure

#### Scenario: Fil d'Ariane d'une fiche
- **WHEN** un visiteur est sur la fiche `/it/carte/v-streetkid`
- **THEN** le fil d'Ariane « Home › Carte › V: Streetkid » renvoie vers `/it/carte`

### Requirement: Fiche publique d'une carte
Chaque carte de jeu active MUST avoir une fiche publique à une adresse stable dérivée de son identifiant de carte, montrant : nom, image, type, couleur, coût, puissance, RAM, texte de règles, mots-clés, impressions (extension, numéro, rareté, illustrateur) et prix de marché indicatif le plus récent avec sa date.

#### Scenario: Fiche française
- **WHEN** un visiteur ouvre `/cartes/v-streetkid`
- **THEN** il voit la carte « V: Streetkid » avec ses caractéristiques et ses impressions

#### Scenario: Carte sans prix
- **WHEN** aucune impression d'une carte n'a de prix de marché
- **THEN** la fiche n'affiche pas de bloc de prix

### Requirement: Contenu traduit de la fiche
La fiche française MUST utiliser le nom, le texte de règles et l'image de l'impression française quand elle existe, et l'anglais sinon. La fiche anglaise MUST utiliser le contenu anglais. Les fiches allemande, espagnole et italienne MUST utiliser le nom et l'image de l'impression anglaise, et le texte de règles traduit dans leur langue quand une traduction à jour existe, le texte anglais sinon ; dans ce cas la fiche MUST indiquer que le texte de la carte est en anglais.

#### Scenario: Carte sans impression française
- **WHEN** une carte n'a pas d'impression française
- **THEN** sa fiche française affiche le nom et le texte anglais, avec l'interface en français

#### Scenario: Fiche allemande traduite
- **WHEN** un visiteur ouvre `/de/karten/v-streetkid`
- **THEN** il voit le nom anglais « V: Streetkid », le texte de règles en allemand et l'interface en allemand

#### Scenario: Fiche espagnole sans traduction
- **WHEN** une carte n'a pas de traduction espagnole à jour de son texte de règles
- **THEN** sa fiche espagnole affiche le texte anglais avec une mention indiquant qu'il est en anglais

### Requirement: Liens entre les fiches
Chaque fiche de carte MUST proposer des liens vers les cartes précédente et suivante dans l'ordre du catalogue et vers au plus 6 autres cartes de la même couleur.

#### Scenario: Navigation
- **WHEN** un visiteur est sur la fiche d'une carte rouge
- **THEN** il voit des liens vers d'autres cartes rouges

### Requirement: Passage à l'application
Le catalogue et chaque fiche MUST proposer une action pour suivre la carte dans sa collection. Pour un visiteur non connecté, elle MUST mener à la création de compte ; pour un utilisateur connecté, elle MUST ouvrir la carte dans l'explorateur de l'application.

#### Scenario: Utilisateur connecté
- **WHEN** un utilisateur connecté clique « Ajouter à ma collection » sur une fiche
- **THEN** l'explorateur de cartes s'ouvre sur cette carte

### Requirement: Fraîcheur du catalogue public
Les pages du catalogue public MUST refléter un ajout de carte ou une mise à jour des prix au plus tard une heure après l'import, sans nouveau déploiement.

#### Scenario: Import de prix
- **WHEN** l'import quotidien des prix se termine
- **THEN** les fiches affichent les nouveaux prix dans l'heure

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
