# site/usage-events Specification

## Purpose
Mesurer anonymement, sans cookie, ce que les visiteurs font sur le site (recherches, filtres, ajouts de cartes, imports) pour les statistiques d'administration sur 90 jours.

## Requirements

### Requirement: Événements d'usage suivis
Le site SHALL enregistrer les événements d'usage suivants, et eux seuls :
- `search` : une recherche du catalogue, avec le terme normalisé et le nombre de résultats ;
- `filter` : un filtre du catalogue activé, avec sa clé et sa valeur (ex. `rarity:rare`) ;
- `collection-add` : une carte ajoutée à la collection, avec l'identifiant de l'impression ;
- `wishlist-add` : une carte ajoutée aux souhaits, avec l'identifiant de l'impression ;
- `import` : un import appliqué (`collection` ou `deck`), avec le nombre de lignes.

L'envoi SHALL se faire après l'interaction, sans retarder l'interface, et son échec (réseau coupé, refus) SHALL rester invisible.

#### Scenario: Recherche sans résultat
- **WHEN** un visiteur tape « jonny silverhand » dans le catalogue et la liste reste vide
- **THEN** un événement `search` est enregistré avec le terme `jonny silverhand` et 0 résultat

#### Scenario: Ajout à la collection
- **WHEN** un membre ajoute une impression à sa collection
- **THEN** un événement `collection-add` est enregistré avec l'identifiant de l'impression

#### Scenario: Hors ligne
- **WHEN** l'application installée filtre le catalogue sans réseau
- **THEN** aucune erreur n'est affichée et le filtrage fonctionne normalement

### Requirement: Recherche mesurée une fois stabilisée
Un événement `search` SHALL être enregistré quand le terme reste inchangé pendant 1,5 seconde et compte au moins 2 caractères. Le terme SHALL être normalisé (minuscules, espaces réduits, 60 caractères au plus). Un même terme MUST NOT être enregistré deux fois dans la même page ouverte.

#### Scenario: Frappe en cours
- **WHEN** un visiteur tape « joh », « john », « johnny » à moins de 1,5 seconde d'intervalle puis s'arrête
- **THEN** un seul événement `search` est enregistré, pour `johnny`

#### Scenario: Même terme répété
- **WHEN** un visiteur recherche `johnny`, efface, puis recherche `johnny` à nouveau sans quitter la page
- **THEN** un seul événement `search` est enregistré pour `johnny`

### Requirement: Filtre mesuré à son activation
Un événement `filter` SHALL être enregistré pour chaque valeur de filtre nouvellement activée, une fois les filtres inchangés pendant 1,5 seconde. Le tri, la page, la recherche et les valeurs par défaut MUST NOT produire d'événement `filter`.

#### Scenario: Deux couleurs cochées
- **WHEN** un visiteur coche les couleurs rouge puis bleu et attend
- **THEN** deux événements `filter` sont enregistrés, `colors:red` et `colors:blue`

### Requirement: Contenu d'un événement
Un événement SHALL contenir uniquement : la date et l'heure, le jour UTC, son nom, sa valeur (texte de 100 caractères au plus), un nombre éventuel, la langue, le type d'appareil et l'indication connecté ou non. Il MUST NOT contenir d'adresse IP, d'agent utilisateur, d'empreinte de visiteur ni d'identifiant de compte, et aucun cookie ni stockage du navigateur MUST NOT être utilisé.

#### Scenario: Membre connecté
- **WHEN** un membre ajoute une carte à ses souhaits
- **THEN** l'événement indique « connecté » sans identifiant de compte

### Requirement: Événements exclus et abus
Les événements des administrateurs et des robots identifiés MUST NOT être enregistrés, ni aucun événement quand la mesure d'audience est désactivée (`AUDIENCE_TRACKING=off`). La réception SHALL être ouverte sans session, limitée en débit par IP, et SHALL refuser avec le statut 400 un événement de nom inconnu ou de valeur invalide.

#### Scenario: Nom inconnu
- **WHEN** un événement `purchase` est envoyé
- **THEN** il est refusé avec le statut 400 et n'est pas enregistré

#### Scenario: Envoi en masse
- **WHEN** une même IP envoie plus d'événements que la limite sur la fenêtre
- **THEN** les événements en trop sont refusés avec le statut 429

### Requirement: Conservation de 90 jours des événements
Les événements SHALL être supprimés 90 jours après leur enregistrement, par la tâche planifiée quotidienne. La politique de confidentialité SHALL décrire ces événements et leur durée de conservation dans les 5 langues.

#### Scenario: Purge
- **WHEN** la tâche quotidienne s'exécute
- **THEN** les événements de plus de 90 jours sont supprimés, les autres restent
