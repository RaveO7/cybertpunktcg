# Tâches

## 1. Schéma

- [x] 1.1 Ajouter `PageView` et `StatsSalt` à `prisma/schema.prisma` (skill `changement-schema`), appliquer à la base SQLite locale ; vérifié par `node scripts/prisma.mjs generate` et `npm run typecheck`

## 2. Collecte des pages vues

- [x] 2.1 Fonctions pures de `src/lib/audience/` (type d'appareil, détection des robots, source réduite au domaine externe, exclusion de `/admin`) ; vérifié par `tests/unit/audience.test.ts`
- [x] 2.2 Sel du jour et empreinte (`upsert` de `StatsSalt`, cache mémoire par jour), enregistrement d'une page vue et purge (pages vues > 90 jours, sels passés) ; vérifié par `tests/db/audience.test.ts` (même empreinte le même jour, différente le lendemain, purge), nettoyage en `finally`
- [x] 2.3 Route `POST /api/stats/view` (schéma Zod `pageViewSchema`, corps `text/plain`, limite par IP, robots et `/admin` ignorés, 204) ; vérifié par `tests/db/stats-view-route.test.ts` (enregistrée, paramètres retirés, robot ignoré, 400, 429)
- [x] 2.4 Purge ajoutée au cron quotidien `/api/cron/import-prices` ; vérifié par le test du cron existant (`tests/db/cron-import.test.ts`) étendu
- [x] 2.5 Composant `PageViewTracker` dans `SiteShell` (`sendBeacon` après `whenIdle`, à chaque changement de chemin interne, source seulement à la première page, inactif sur `/admin`) ; vérifié en local : navigation `/fr` → `/fr/decks` → deux lignes en base, aucune sur `/fr/admin`
- [x] 2.6 Politique de confidentialité : mesure maison sans cookie, conservation 90 jours (5 langues) ; vérifié par `npx vitest run tests/unit/i18n-messages.test.ts`

## 3. Données des statistiques

- [x] 3.1 `src/lib/admin-stats/period.ts` (bornes 7/30/90 j, période précédente, jours UTC, variation) ; vérifié par `tests/unit/admin-stats-period.test.ts`
- [x] 3.2 Blocs Audience, Comptes, Activité, Tournois et boutiques, Santé technique (`src/lib/admin-stats/*.ts`) ; vérifié par `tests/db/admin-stats.test.ts` sur des données créées puis supprimées (jours à zéro, visiteur sur deux jours, compte actif, deck créé, boutique en attente, tâche en échec)
- [x] 3.3 Bloc Vercel (`vercel.ts`) : appel de l'API Web Analytics, réponse validée par Zod, états `unconfigured` / `error` / `ok`, fenêtre limitée à 30 jours ; vérifié par `tests/unit/admin-stats-vercel.test.ts` (fetch simulé : jeton absent, erreur 500, réponse valide)
- [x] 3.4 Route `GET /api/admin/statistics?days=` (admin seulement, 400 si durée inconnue) et schéma `adminStatisticsSchema` ; vérifié par `tests/db/admin-statistics-route.test.ts` (401, 403, 400, 200 conforme au schéma)

## 4. Page d'administration

- [x] 4.1 Chemin `/admin/statistiques` dans `pathnames`, page `src/app/[locale]/admin/statistiques/page.tsx` (`privateMetadata`), lien depuis `/admin` ; vérifié par `npm run typecheck`
- [x] 4.2 Composants `src/components/admin-stats/` (chargement, refus, sélecteur de période dans l'URL, six blocs, histogramme `DailyBars`, lien Speed Insights) ; vérifié par captures desktop + mobile de `fr/admin/statistiques` avec un compte admin de test
- [x] 4.3 Textes du bloc i18n `adminStats` en 5 langues ; vérifié par `npx vitest run tests/unit/i18n-messages.test.ts`

## 5. Mise en service

- [x] 5.1 Variables `VERCEL_ANALYTICS_PROJECT_ID` et `VERCEL_ANALYTICS_TEAM_SLUG` en Production ; vérifié par `vercel env ls production`
- [x] 5.2 Vérification d'ensemble : `npm run verify` vert (hook), essai local de la page (période 7/30/90, bloc Vercel « non configuré » en local)

## Workflow follow-up

- Jeton `VERCEL_ANALYTICS_TOKEN` : la CLI ne peut pas créer de jeton (403 « Cannot create tokens for this app ») ; à créer sur vercel.com/account/tokens puis `vercel env add VERCEL_ANALYTICS_TOKEN production`. D'ici là, le bloc Vercel affiche « non configuré ».

- Arrêt avant fusion : modification de `prisma/schema.prisma` (accord requis).
- Après fusion : contrôle en production du bloc Vercel et d'une page vue enregistrée.
- Archiver le change (`opsx:archive`).
