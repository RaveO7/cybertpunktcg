# site/error-tracking Specification

## Purpose
Envoyer à Sentry les erreurs du navigateur avec des piles lisibles, sans charger son module tant qu'aucune erreur ne survient ni publier les source maps.

## Requirements

### Requirement: Erreurs du navigateur envoyées à Sentry
Quand une clé Sentry est configurée, chaque erreur JavaScript remontée par le suivi d'erreurs existant SHALL aussi être envoyée à Sentry (région UE), avec la page ramenée à sa route (jetons de partage masqués, comme une page vue), la version du site et l'indication service worker. Le suivi existant (journal, alerte, base 30 jours, bloc Santé) SHALL continuer à fonctionner à l'identique.

#### Scenario: Erreur d'un composant
- **WHEN** un composant lève une erreur dans le navigateur d'un visiteur
- **THEN** l'erreur apparaît dans Sentry et dans le bloc Santé des statistiques

### Requirement: Chargement à la demande
Le module Sentry MUST NOT être chargé tant qu'aucune erreur ne survient dans la page. Il SHALL être chargé à la première erreur, sans enregistrement de session (replay), sans mesure de performance (tracing), sans cookie ni stockage du navigateur.

#### Scenario: Page sans erreur
- **WHEN** un visiteur parcourt le site sans erreur
- **THEN** aucun fichier de Sentry n'est téléchargé

### Requirement: Piles d'appel lisibles
Le build de production SHALL envoyer à Sentry les source maps du code navigateur, puis les retirer des fichiers publiés : les piles d'appel SHALL être lisibles dans Sentry et les source maps MUST NOT être servies par le site.

#### Scenario: Source map publique
- **WHEN** quelqu'un demande un fichier `.js.map` du site en production
- **THEN** il reçoit une réponse 404

### Requirement: Désactivation sans clé
Sans clé Sentry (`NEXT_PUBLIC_SENTRY_DSN`) le site SHALL fonctionner sans rien envoyer à Sentry, et sans jeton d'envoi (`SENTRY_AUTH_TOKEN`) ou si l'envoi échoue, le build SHALL réussir, les source maps étant toujours retirées. La politique de confidentialité SHALL mentionner Sentry dans les 5 langues.

#### Scenario: Build local
- **WHEN** le build de production est lancé sans variables Sentry
- **THEN** il réussit et aucune source map n'est publiée
