# site/audience-tracking Specification

## Purpose
Mesurer l'audience du site sans cookie ni donnée personnelle conservée, pour alimenter les statistiques d'administration sur 90 jours.

## Requirements

### Requirement: Mesure de chaque page affichée
Le site SHALL enregistrer une page vue à chaque affichage d'une page publique ou connectée, y compris lors d'une navigation interne sans rechargement. La mesure SHALL être envoyée après l'affichage, sans retarder le premier rendu, et son échec (réseau coupé, refus) SHALL rester invisible pour le visiteur.

#### Scenario: Navigation interne
- **WHEN** un visiteur ouvre `/fr/cards` puis navigue vers `/fr/decks` sans recharger
- **THEN** deux pages vues sont enregistrées, une par chemin

#### Scenario: Hors ligne
- **WHEN** l'application installée affiche une page sans réseau
- **THEN** aucune erreur n'est affichée et la page fonctionne normalement

### Requirement: Contenu d'une page vue
Une page vue SHALL contenir uniquement : la date et l'heure, le chemin sans paramètres de requête, la langue, le domaine de la source si elle est externe au site, le type d'appareil (mobile, tablette, ordinateur), le pays déduit par l'hébergeur, l'indication connecté ou non, et l'empreinte du jour. Elle MUST NOT contenir d'adresse IP, d'agent utilisateur complet, d'identifiant de compte ni de paramètre d'URL.

#### Scenario: Paramètres retirés, chemin commun aux langues
- **WHEN** un visiteur ouvre `/en/cards?q=johnny`
- **THEN** la page vue enregistrée a pour chemin `/cartes` et pour langue `en`

#### Scenario: Source interne ignorée
- **WHEN** la page précédente est une page du site
- **THEN** la page vue n'a pas de source

#### Scenario: Source externe
- **WHEN** un visiteur arrive depuis `https://www.google.com/search?q=x`
- **THEN** la source enregistrée est `google.com`

### Requirement: Chemin ramené à sa page
Le chemin enregistré SHALL être celui d'une page connue du site, le même dans toutes les langues : seuls les noms publics (carte, boutique, extension…) gardent leur valeur ; jetons et identifiants sont remplacés par leur nom, pour qu'aucun secret ne soit conservé.

#### Scenario: Jeton de partage masqué
- **WHEN** un visiteur ouvre un classeur partagé `/fr/classeur/<jeton>`
- **THEN** la page vue enregistrée a pour chemin `/classeur/[token]`, sans le jeton

### Requirement: Visiteurs uniques par empreinte du jour
Le site SHALL compter les visiteurs uniques par une empreinte calculée à partir de l'IP et de l'agent utilisateur, hachés avec un sel aléatoire propre au jour (UTC). Le sel d'un jour passé SHALL être effacé, de sorte qu'une empreinte ne puisse plus être recalculée ni reliée à celle d'un autre jour. Aucun cookie ni stockage du navigateur MUST NOT être utilisé pour la mesure.

#### Scenario: Même visiteur le même jour
- **WHEN** un visiteur affiche trois pages le même jour depuis le même navigateur
- **THEN** les trois pages vues portent la même empreinte et comptent pour un visiteur

#### Scenario: Jour suivant
- **WHEN** le même visiteur revient le lendemain
- **THEN** son empreinte est différente de celle de la veille

### Requirement: Visites exclues
Le site MUST NOT enregistrer de page vue pour les pages `/admin` (toutes langues) ni pour les robots identifiés par leur agent utilisateur. Une mesure refusée SHALL être répondue sans erreur visible.

#### Scenario: Page d'administration
- **WHEN** un administrateur ouvre `/fr/admin/statistiques`
- **THEN** aucune page vue n'est enregistrée

#### Scenario: Robot déclaré
- **WHEN** une mesure arrive avec un agent utilisateur de robot (ex. « Googlebot », « HeadlessChrome »)
- **THEN** elle est ignorée

### Requirement: Abus de la mesure
La réception des mesures SHALL être ouverte sans session, limitée en débit par IP, et SHALL rejeter toute mesure dont le contenu est invalide (chemin qui ne correspond à aucune page du site, champs trop longs).

#### Scenario: Envoi en masse
- **WHEN** une même IP envoie plus de mesures que la limite sur la fenêtre
- **THEN** les mesures en trop sont refusées avec le statut 429 et ne sont pas enregistrées

#### Scenario: Mesure invalide
- **WHEN** une mesure arrive avec un chemin qui ne commence pas par `/`
- **THEN** elle est refusée avec le statut 400

### Requirement: Conservation de 90 jours
Les pages vues SHALL être supprimées 90 jours après leur enregistrement, par la tâche planifiée quotidienne. La politique de confidentialité SHALL décrire cette mesure et sa durée de conservation dans les 5 langues.

#### Scenario: Purge
- **WHEN** la tâche quotidienne s'exécute
- **THEN** les pages vues de plus de 90 jours et les sels des jours passés sont supprimés, les autres restent
