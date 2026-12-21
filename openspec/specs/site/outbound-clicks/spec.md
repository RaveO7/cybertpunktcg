# site/outbound-clicks Specification

## Purpose
Compter les clics vers CardNexus depuis les liens d'achat du site, sans cookie ni donnée personnelle conservée, pour mesurer ce que le partenariat apporte dans les statistiques d'administration.

## Requirements

### Requirement: Mesure de chaque clic d'achat CardNexus
Le site SHALL enregistrer un clic sortant à chaque activation d'un lien d'achat CardNexus, à cinq emplacements : le bouton « Acheter sur CardNexus » de la fiche carte, le bouton d'une ligne du tableau des impressions, le bouton « Acheter sur CardNexus » de la fenêtre de carte de l'application, le bouton « Acheter les cartes manquantes » d'un deck (lien panier ou repli qui copie la liste) et le lien CardNexus d'une ligne de la liste de souhaits. Un clic au bouton principal, au bouton du milieu ou au clavier SHALL être compté. La mesure MUST NOT retarder ni empêcher l'ouverture de CardNexus, et son échec SHALL rester invisible pour le visiteur.

#### Scenario: Bouton de la fiche carte
- **WHEN** un visiteur clique sur « Acheter » de la fiche de Johnny Silverhand
- **THEN** CardNexus s'ouvre dans un nouvel onglet et un clic est enregistré avec l'emplacement « fiche carte » et la carte Johnny Silverhand

#### Scenario: Clic du milieu
- **WHEN** un visiteur ouvre le lien CardNexus d'une ligne d'impression d'un clic du milieu
- **THEN** un clic est enregistré avec l'emplacement « ligne d'impression »

#### Scenario: Deck sans identifiant partenaire
- **WHEN** un visiteur clique sur « Acheter les cartes manquantes » alors que la liste est copiée pour le Cart Wizard
- **THEN** un clic est enregistré avec l'emplacement « deck », sans carte

#### Scenario: Autres sites marchands
- **WHEN** un visiteur clique sur le lien eBay de sa liste de souhaits
- **THEN** aucun clic sortant n'est enregistré

### Requirement: Contenu d'un clic sortant
Un clic sortant SHALL contenir uniquement : la date et l'heure, l'emplacement, la carte concernée par son nom public (aucune pour le deck), la langue de la page, le type d'appareil, le pays déduit par l'hébergeur et l'empreinte du jour, calculée comme celle des pages vues. Il MUST NOT contenir d'adresse IP, d'agent utilisateur complet, d'identifiant de compte, de deck ni d'adresse de destination.

#### Scenario: Fenêtre de carte de l'application
- **WHEN** un visiteur connecté clique sur « Acheter sur CardNexus » dans la fenêtre d'une carte du catalogue
- **THEN** CardNexus s'ouvre dans un nouvel onglet et un clic est enregistré avec l'emplacement « fenêtre de carte » et la carte

#### Scenario: Ligne de la liste de souhaits
- **WHEN** un visiteur connecté clique sur CardNexus pour une carte de sa liste de souhaits
- **THEN** le clic enregistré porte l'emplacement « liste de souhaits » et la carte, sans rien qui relie le clic à son compte

#### Scenario: Même visiteur le même jour
- **WHEN** un visiteur clique trois fois le même jour depuis le même navigateur
- **THEN** les trois clics portent la même empreinte et comptent pour un visiteur

### Requirement: Clics exclus
Le site MUST NOT enregistrer de clic sortant venant d'un robot identifié par son agent utilisateur ni d'un compte administrateur. Un clic exclu SHALL être répondu sans erreur visible.

#### Scenario: Administrateur
- **WHEN** un compte administrateur clique sur « Acheter » d'une fiche carte
- **THEN** aucun clic n'est enregistré

### Requirement: Abus de la mesure des clics
La réception des clics SHALL être ouverte sans session, limitée en débit par IP, et SHALL rejeter (400) tout clic invalide : emplacement inconnu, carte absente du catalogue, carte manquante pour un emplacement de carte, ou carte fournie pour le deck.

#### Scenario: Carte inconnue
- **WHEN** un clic arrive pour une carte qui n'existe pas dans le catalogue
- **THEN** il est refusé avec le statut 400 et n'est pas enregistré

#### Scenario: Envoi en masse
- **WHEN** une même IP envoie plus de clics que la limite sur la fenêtre
- **THEN** les clics en trop sont refusés avec le statut 429

### Requirement: Conservation des clics de 90 jours
Les clics sortants SHALL être supprimés 90 jours après leur enregistrement, par la tâche planifiée quotidienne. La politique de confidentialité SHALL décrire ce comptage et sa durée de conservation dans les 5 langues.

#### Scenario: Purge
- **WHEN** la tâche quotidienne s'exécute
- **THEN** les clics de plus de 90 jours sont supprimés, les autres restent
