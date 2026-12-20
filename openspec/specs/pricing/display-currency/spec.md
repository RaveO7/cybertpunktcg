# pricing/display-currency Specification

## Purpose
Choisit la monnaie dans laquelle l'application affiche les prix (selon le pays du visiteur, ou selon son choix manuel, qui passe toujours avant), et définit quel prix montrer pour une carte dans cette monnaie.

## Requirements

### Requirement: Monnaie automatique selon le pays
Sans choix manuel, la monnaie d'affichage MUST dépendre du pays de connexion : € pour les pays d'Europe (hors Royaume-Uni), £ pour le Royaume-Uni, $ pour les États-Unis et tous les autres pays. Un pays inconnu MUST donner le €.

#### Scenario: Visiteur en France
- **WHEN** un visiteur sans choix manuel se connecte depuis la France
- **THEN** les prix sont affichés en €

#### Scenario: Visiteur aux États-Unis
- **WHEN** un visiteur sans choix manuel se connecte depuis les États-Unis
- **THEN** les prix sont affichés en $

#### Scenario: Visiteur au Japon
- **WHEN** un visiteur sans choix manuel se connecte depuis le Japon
- **THEN** les prix sont affichés en $

#### Scenario: Visiteur au Royaume-Uni
- **WHEN** un visiteur sans choix manuel se connecte depuis le Royaume-Uni
- **THEN** les prix sont affichés en £

### Requirement: Choix manuel de la monnaie
Les réglages MUST proposer « Monnaie » avec Automatique, €, $ et £. Un choix autre qu'Automatique MUST passer avant le pays, sur toutes les pages, jusqu'à ce que l'utilisateur le change. Revenir à Automatique MUST rendre la main au pays.

#### Scenario: Européen qui choisit le dollar
- **WHEN** un visiteur en France choisit $ dans les réglages
- **THEN** les prix sont affichés en $, même aux visites suivantes depuis la France

#### Scenario: Retour à automatique
- **WHEN** l'utilisateur repasse la monnaie sur Automatique
- **THEN** la monnaie suit à nouveau son pays

### Requirement: Enregistrement du choix manuel
Pour un utilisateur connecté, le choix de monnaie MUST être enregistré sur son compte et appliqué sur tous ses appareils. Le choix enregistré sur le compte MUST passer avant celui du navigateur. Sans compte, le choix MUST être enregistré dans le navigateur. Hors ligne, l'application MUST utiliser le dernier choix connu.

#### Scenario: Deuxième appareil
- **WHEN** un utilisateur connecté choisit £ sur son téléphone puis ouvre l'application sur son ordinateur
- **THEN** l'ordinateur affiche les prix en £

#### Scenario: Visiteur sans compte
- **WHEN** un visiteur sans compte choisit $ puis revient plus tard sur le même navigateur
- **THEN** les prix sont affichés en $

### Requirement: Prix d'une carte dans la monnaie d'affichage
Le prix d'une carte MUST venir de la source de la monnaie : Cardmarket pour €, TCGplayer pour $, Cardmarket converti au taux du jour pour £. Si cette source n'a pas de prix pour la carte, l'autre source MUST être utilisée, convertie, et le prix MUST être marqué « converti ». Sans aucun prix, la valeur MUST rester vide, sans prix inventé.

#### Scenario: Carte sans prix TCGplayer pour un visiteur en $
- **WHEN** une carte n'a qu'un prix Cardmarket de 10 € et que le taux du jour est 1,10 $ pour 1 €
- **THEN** la carte affiche 11,00 $ avec la mention « converti »

#### Scenario: Visiteur en £
- **WHEN** une carte vaut 10 € sur Cardmarket et que le taux du jour est 0,85 £ pour 1 €
- **THEN** la carte affiche 8,50 £ avec la mention « converti »

#### Scenario: Aucun prix
- **WHEN** une carte n'a de prix sur aucune source
- **THEN** son prix reste vide

### Requirement: Écrans affichés dans la monnaie d'affichage
La collection (cartes, total, statistiques), la fiche carte, les graphiques d'historique, le tableau de bord et l'investissement MUST afficher leurs montants dans la monnaie d'affichage. Un historique MUST convertir chaque jour au taux de ce jour. La devise proposée par défaut pour un nouvel achat MUST être la monnaie d'affichage. Les alertes de la liste de souhaits et les fiches publiques MUST rester sur le prix Cardmarket en €.

#### Scenario: Changement de monnaie
- **WHEN** l'utilisateur passe de € à $
- **THEN** les prix et totaux de la collection, de la fiche carte et du tableau de bord s'affichent en $ sans recharger la page

#### Scenario: Nouvel achat
- **WHEN** un utilisateur dont la monnaie d'affichage est la £ ajoute un exemplaire avec un prix d'achat
- **THEN** la devise de l'achat proposée est la £

#### Scenario: Fiche publique
- **WHEN** un visiteur des États-Unis ouvre la fiche publique d'une carte
- **THEN** le prix affiché est le prix Cardmarket en €
