# Proposal

## Why

Les statistiques d'administration disent quelles pages sont vues, mais pas ce que les visiteurs y font : ce qu'ils cherchent sans le trouver, quelles cartes les intéressent, quels filtres servent, où ils cliquent, et si les inscrits reviennent. Les erreurs du navigateur sont déjà remontées, mais leurs piles d'appel minifiées sont illisibles. Ces données doivent arriver sans bandeau de consentement (le site n'en a pas et ne veut pas en avoir) et sans alourdir les pages.

## What Changes

- **Événements d'usage maison**, anonymes et sans cookie, gardés 90 jours comme les pages vues :
  - recherches du catalogue (terme normalisé et nombre de résultats, dont les recherches sans résultat) ;
  - filtres du catalogue utilisés ;
  - cartes ajoutées à la collection et aux souhaits ;
  - imports de collection et de deck.
- **Carte des clics maison** (remplace Microsoft Clarity, écarté car il exige un consentement) : position des clics par page et par type d'appareil, sans identifiant de visiteur ni lien entre pages, avec repérage des clics répétés (rage) et des clics sur des éléments non cliquables. Pas d'enregistrement de session.
- **Sentry (offre gratuite, région UE)** pour les erreurs du navigateur : chargé seulement quand une erreur survient, piles lisibles grâce aux source maps envoyées à Sentry au build puis retirées du site. L'outil maison existant (alerte, base 30 jours, bloc Santé) reste en place. Désactivé tant que les clés Sentry ne sont pas configurées.
- **Statistiques d'administration** : nouveaux blocs Usage (recherches, recherches sans résultat, filtres, cartes consultées et ajoutées, imports) et Parcours (inscrits → première carte → premier deck, retour après 7 et 30 jours, calculés depuis les données existantes) ; nouvelle page « Carte des clics ».
- **En-têtes de sécurité** : le site peut s'afficher dans un cadre de sa propre origine (`frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`), nécessaire à la carte des clics. Toujours interdit à tout autre site.
- **Politique de confidentialité** mise à jour dans les 5 langues (événements, clics, Sentry) ; elle continue d'indiquer qu'aucun consentement n'est demandé.

## Capabilities

### New Capabilities
- `site/usage-events` : événements d'usage anonymes (recherche, filtres, ajouts de cartes, imports), réception, exclusions, conservation.
- `site/click-map` : mesure anonyme des clics par page et type d'appareil, détection rage / non cliquable, conservation.
- `site/error-tracking` : envoi des erreurs du navigateur à Sentry avec piles lisibles, chargement à la demande, désactivation sans clé.

### Modified Capabilities
- `admin/statistics` : blocs Usage et Parcours, page Carte des clics.

## Impact

- Base : deux tables (`UsageEvent`, `ClickSample`) dans `prisma/schema.prisma` et le schéma SQLite ; ajout seulement, non destructeur (accord demandé avant fusion, règle du projet).
- API : `POST /api/stats/event`, `POST /api/stats/clicks` (ouvertes, limitées par IP) ; enregistrement côté serveur dans `POST /api/collection`, `POST /api/wishlist`, `POST /api/collection/import` ; `GET /api/admin/click-map`.
- Client : `src/lib/client/` (envoi des événements, suivi des clics), explorateur de cartes, import de deck, `src/lib/client/error-reporting.ts`.
- Admin : `src/lib/admin-stats/`, `src/components/admin-stats/`, nouvelle page `/admin/statistiques/clics`.
- Dépendances : `@sentry/browser` (chargé à la demande), `@sentry/cli` (build). Variables : `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`.
- Cron quotidien : purge des événements et des clics de plus de 90 jours.
- `next.config.ts` : en-têtes `frame-ancestors` / `X-Frame-Options`, source maps navigateur produites au build.
- i18n : `legal` et blocs admin dans les 5 langues.
