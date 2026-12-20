# site/click-map Specification

## Purpose
Relever anonymement la position des clics de chaque page, sans texte ni visiteur ni lien entre pages, pour repérer dans l'administration ce qui gêne (clics répétés, clics sans effet).

## Requirements

### Requirement: Mesure des clics par page
Le site SHALL relever les clics des visiteurs sur chaque page publique ou connectée (hors `/admin`), au plus 50 par page affichée, et les envoyer en un seul lot quand le visiteur quitte la page, la cache ou en change. L'envoi MUST NOT retarder l'interface et son échec SHALL rester invisible.

#### Scenario: Navigation interne
- **WHEN** un visiteur clique trois fois sur `/fr/cards` puis navigue vers `/fr/decks`
- **THEN** un lot de trois clics est enregistré pour `/cartes`

#### Scenario: Plafond
- **WHEN** un visiteur clique 80 fois sur la même page
- **THEN** seuls les 50 premiers clics sont envoyés

### Requirement: Contenu d'un clic
Un clic SHALL contenir uniquement : la date et l'heure, le jour UTC, le chemin ramené à sa page (comme une page vue : jetons et identifiants masqués), la largeur de la fenêtre, la position horizontale en proportion de la largeur du document, la position verticale en pixels depuis le haut du document, le type d'appareil, la nature de l'élément cliqué (`link`, `button`, `field`, `other`) et les indicateurs « répété » et « non cliquable ». Il MUST NOT contenir de texte de la page, de saisie, d'adresse IP, d'agent utilisateur, d'empreinte ni d'identifiant de compte, et aucun cookie ni stockage du navigateur MUST NOT être utilisé. Les clics de deux pages différentes MUST NOT pouvoir être reliés entre eux. Un clic sur un élément toujours à l'écran (barre de navigation du bas, élément fixe, fenêtre) MUST NOT être relevé : il n'a pas de place dans la page déroulée. La position verticale SHALL tenir compte du défilement de la zone principale de l'application.

#### Scenario: Jeton masqué
- **WHEN** un visiteur clique sur un classeur partagé `/fr/classeur/<jeton>`
- **THEN** le clic est enregistré pour `/classeur/[token]`, sans le jeton

### Requirement: Clics répétés et non cliquables
Un clic SHALL être marqué « répété » quand il est le troisième (ou plus) à moins d'une seconde et à moins de 30 pixels des précédents. Un clic SHALL être marqué « non cliquable » quand l'élément cliqué n'est ni dans un lien, un bouton, un champ, un libellé, ni dans un élément de rôle interactif ou focalisable.

#### Scenario: Rage
- **WHEN** un visiteur clique quatre fois en une demi-seconde sur une image de carte
- **THEN** les troisième et quatrième clics sont marqués « répété »

#### Scenario: Texte simple
- **WHEN** un visiteur clique sur un paragraphe de texte
- **THEN** le clic est marqué « non cliquable »

### Requirement: Clics exclus et abus
Les clics des administrateurs, des robots identifiés et ceux reçus quand la mesure d'audience est désactivée (`AUDIENCE_TRACKING=off`) MUST NOT être enregistrés. La réception SHALL être ouverte sans session, limitée en débit par IP, et SHALL refuser avec le statut 400 un lot invalide (chemin hors du site, plus de 50 clics, valeurs hors bornes).

#### Scenario: Lot trop grand
- **WHEN** un lot de 51 clics est envoyé
- **THEN** il est refusé avec le statut 400

### Requirement: Conservation de 90 jours des clics
Les clics SHALL être supprimés 90 jours après leur enregistrement, par la tâche planifiée quotidienne. La politique de confidentialité SHALL décrire cette mesure dans les 5 langues.

#### Scenario: Purge
- **WHEN** la tâche quotidienne s'exécute
- **THEN** les clics de plus de 90 jours sont supprimés, les autres restent

### Requirement: Affichage dans un cadre de même origine
Les pages du site SHALL pouvoir être affichées dans un cadre (`iframe`) d'une page du site lui-même, et MUST NOT pouvoir l'être par un autre site.

#### Scenario: Autre site
- **WHEN** un site tiers intègre une page du site dans un cadre
- **THEN** le navigateur refuse de l'afficher
