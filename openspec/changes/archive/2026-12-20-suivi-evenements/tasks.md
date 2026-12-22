# Tasks

## 1. Base de données

- [x] 1.1 Ajouter `UsageEvent` et `ClickSample` à `prisma/schema.prisma` et au schéma SQLite (skill `changement-schema`), `db push` local — vérifié par `node scripts/prisma.mjs validate` et `npm run typecheck`.

## 2. Réception commune et événements d'usage

- [x] 2.1 Extraire le filtre d'exclusion (`AUDIENCE_TRACKING`, robot, admin) de `/api/stats/view` dans `src/lib/audience/`, réutilisé par la route existante — tests unitaires existants de la route verts.
- [x] 2.2 `src/lib/audience/usage-events.ts` : liste `USAGE_EVENTS`, `normalizeSearchTerm`, `recordUsageEvent`, purge à 90 jours ajoutée à `purgeAudience` — tests unitaires (normalisation) et `tests/db` (enregistrement, purge, nettoyage en `finally`).
- [x] 2.3 Schéma Zod `usageEventSchema` et route `POST /api/stats/event` (limite par IP, 400 sur nom inconnu, 204 exclus) — test de la route (400, 204, enregistrement).
- [x] 2.4 Enregistrement serveur dans `POST /api/collection`, `POST /api/wishlist`, `POST /api/collection/import` après réussite, erreur → `reportError` — tests `tests/db` des routes (événement créé, réponse inchangée).
- [x] 2.5 Client : `src/lib/client/usage-events.ts` (`trackUsage` par `sendBeacon` au repos) et hook `useExplorerTracking` (recherche 1,5 s, ≥ 2 caractères, dédoublonnage ; filtres ajoutés hors valeurs par défaut) branché dans l'explorateur — tests unitaires des fonctions pures (différence de filtres, dédoublonnage) et essai manuel dans l'app (requêtes visibles dans l'onglet réseau).
- [x] 2.6 Événement `import` de deck à l'application d'un import (`TransferPanels`) — essai manuel dans l'app.

## 3. Carte des clics

- [x] 3.1 Fonctions pures `src/lib/audience/clicks.ts` (classement de la cible, non cliquable, répété, bornes) — tests unitaires.
- [x] 3.2 `clickBatchSchema`, route `POST /api/stats/clicks` (chemin via `routePath`, 50 au plus, exclusions, limite par IP) et `recordClicks`, purge à 90 jours — tests `tests/db` (lot valide, 51 clics → 400, jeton masqué, purge).
- [x] 3.3 `ClickTracker` (capture `click`, tampon 50, envoi sur `pagehide` / `visibilitychange` / changement de chemin) monté dans `SiteShell` — essai manuel : lot reçu en quittant la page.
- [x] 3.4 En-têtes `frame-ancestors 'self'` et `X-Frame-Options: SAMEORIGIN` dans `next.config.ts` — test e2e ou unitaire de la config (valeurs attendues).

## 4. Sentry

- [x] 4.1 Lire la doc de la version installée de `@sentry/browser` et `@sentry/cli` (agent `lecteur-doc`), ajouter les dépendances.
- [x] 4.2 Envoi à Sentry à la demande dans `src/lib/client/error-reporting.ts` (import dynamique, init unique, sans replay ni tracing, inactif sans DSN) — test unitaire (pas d'import sans DSN, `captureException` appelé avec DSN, module simulé).
- [x] 4.3 `productionBrowserSourceMaps` + `scripts/sentry-sourcemaps.mjs` après `next build` (inject + upload si jeton, suppression des `.map` toujours) — vérifié par un build local sans variables : réussite et aucun `.map` dans `.next/static`.

## 5. Statistiques d'administration

- [x] 5.1 `src/lib/admin-stats/usage.ts` (recherches, sans résultat, filtres, cartes consultées, cartes ajoutées, imports) branché dans `adminStatistics` — test `tests/db` avec données créées puis supprimées.
- [x] 5.2 `src/lib/admin-stats/journey.ts` (inscrits, 1re carte, 1er deck, retour 7 / 30 jours, comptes trop récents exclus) — test `tests/db`.
- [x] 5.3 Composants `UsageBlocks` et bloc Parcours dans `src/components/admin-stats/`, lien vers la carte des clics, textes en 5 langues — captures desktop et mobile de `fr/admin/statistiques`.
- [x] 5.4 `GET /api/admin/click-map` (admin requis, 5 000 points, classement des pages) et page `/admin/statistiques/clics` (choix page / appareil / période, `iframe` à 390 ou 1280 px, `canvas` de chaleur, rage et non cliquables distingués, pages à jeton sans cadre), textes en 5 langues — test de la route (refus non-admin) et captures desktop et mobile.

## 6. Confidentialité et vérification

- [x] 6.1 Politique de confidentialité (`legal.json`, 5 langues) : événements d'usage, clics, Sentry, durées — `npx vitest run tests/unit/i18n-messages.test.ts tests/unit/i18n-rules-terms.test.ts`.
- [x] 6.2 Essai de bout en bout en local : recherche sans résultat, filtre, ajout à la collection, import, clics puis affichage dans `/admin/statistiques` et la carte des clics ; données de test supprimées.

## Workflow follow-up

- Accord de l'utilisateur sur le changement de schéma avant la fusion.
- L'utilisateur crée le projet Sentry (région UE) et ajoute les 4 variables sur Vercel.
- Archive du change (`opsx:archive`) puis livraison (`/livrer`).
