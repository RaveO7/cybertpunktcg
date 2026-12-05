# Design : statistiques d'administration

## Contexte

- `/admin` (composant `MetaImportAdmin`) et `/admin/boutiques` existent ; les routes admin vérifient le rôle par `requireAdmin` (`src/lib/catalog.ts`), la page client lit l'API avec `api()` et un schéma Zod de `src/lib/api-responses.ts`.
- Vercel Web Analytics et Speed Insights sont déjà chargés après l'affichage (`DeferredAnalytics` dans `SiteShell`). Le projet est en plan Hobby : 30 jours de données, 50 000 événements par mois.
- L'API de requête Web Analytics (`https://api.vercel.com/v1/query/web-analytics/visits/{count,aggregate}`) a été testée sur ce projet avec le jeton de la CLI : `count` → `{ data: { visitors, pageviews } }`, `aggregate?by=route` → `{ data: [{ route, visitors, pageviews }] }` (avec une ligne `"Others"`). Speed Insights n'a pas d'API REST publique (CLI seulement) : lien vers le tableau de bord.
- Modèle à suivre pour une table purgée par le cron : `ClientError` (`src/lib/client-errors.ts`, purge dans `/api/cron/import-prices`).
- Les sessions sont prolongées au plus une fois par jour (`expiresAt = maintenant + 400 jours`) : la dernière ouverture d'un compte se déduit de `expiresAt − 400 jours`, à un jour près, sans nouvelle colonne.

## Objectifs / hors objectifs

**Objectifs** : collecte anonyme fiable et peu coûteuse ; une seule requête API pour la page ; chaque bloc indépendant (une panne de Vercel n'empêche pas le reste).

**Hors objectifs** : temps réel, export, événements personnalisés, statistiques par compte, Speed Insights intégré.

## Décisions

### 1. Une ligne par page vue (table `PageView`)
Colonnes : `id`, `createdAt` (indexé), `day` (date UTC `AAAA-MM-JJ`, indexée), `path` (chemin interne, ex. `/cartes/johnny`, identique quelle que soit la langue), `locale`, `referrer` (domaine externe ou null), `device` (`mobile` | `tablet` | `desktop`), `country` (code ISO ou null), `signedIn` (booléen), `visitorHash`.
Volume attendu : quelques centaines de vues par jour, soit moins de 100 000 lignes sur 90 jours : agréger à la lecture (`groupBy`, `count`) suffit. *Alternative écartée* : compteurs agrégés par jour, impossibles à combiner avec les visiteurs uniques.

### 2. Empreinte du jour avec sel stocké (table `StatsSalt`)
`StatsSalt { day String @id, value String }` : le sel du jour est tiré au hasard (32 octets) à la première mesure du jour (`upsert`, sans conflit entre instances), puis `visitorHash = sha256(sel + ip + userAgent)` tronqué à 16 caractères hexadécimaux. La purge quotidienne efface les sels des jours passés : l'empreinte d'hier ne peut plus être recalculée. *Alternative écartée* : HMAC d'un secret fixe et de la date, recalculable à tout moment par qui détient le secret.
L'IP vient de `clientIp()` (`src/lib/rate-limit.ts`) ; sans IP (local), chaîne vide.

### 3. Collecte côté navigateur, chemin interne
Composant client `PageViewTracker` dans `SiteShell`, à côté de `DeferredAnalytics` : à chaque changement de `useInternalPathname()`, après `whenIdle`, `navigator.sendBeacon('/api/stats/view', JSON)` avec `{ path, locale, referrer }` (`referrer` = `document.referrer` à la première page, puis rien : la navigation interne n'a pas de source externe). `sendBeacon` ne bloque pas la page et n'expose aucune erreur ; s'il renvoie `false` (hors ligne), la mesure est abandonnée — volontairement, rien à afficher.
Le composant ne s'active pas sur `/admin*`. *Alternative écartée* : mesure dans `src/proxy.ts` — compterait les préchargements et les robots sans JavaScript, et raterait les navigations internes.

### 4. Route `POST /api/stats/view`
Ouverte, limitée par IP (`rateLimit(clientKey(request, "page-view"), 120, 10 min)`), corps validé par Zod (`pageViewSchema` dans `src/lib/api-schemas`) : `path` commence par `/`, ≤ 300 caractères ; `locale` parmi les langues ; `referrer` URL optionnelle ≤ 500. Le serveur ajoute appareil (agent utilisateur), pays (`x-vercel-ip-country`), connecté (présence du cookie de session, sans lecture en base ni lien avec le compte), filtre robots (`/bot|crawl|spider|slurp|headless|lighthouse|preview/i`) et `/admin`, réduit la source au domaine (sans `www.`) et l'ignore si c'est le site lui-même. Réponse 204 dans tous les cas acceptés, y compris ignorés. Erreur d'écriture : `reportError`, 204 quand même (la mesure n'est pas critique).
Interrupteur `AUDIENCE_TRACKING=off` : la route répond 204 sans rien écrire. Posé sur le serveur des tests e2e (les navigateurs émulés de Playwright n'annoncent pas « Headless » et seraient comptés), il sert aussi d'arrêt d'urgence en production.
`sendBeacon` envoie en `text/plain` : la route lit `request.text()` puis `JSON.parse` dans le schéma.

### 5. Lecture : `GET /api/admin/statistics?days=7|30|90`
Service `src/lib/admin-stats/` :
- `period.ts` (pur) : bornes de la période et de la précédente, liste des jours UTC, variation en %.
- `audience.ts`, `accounts.ts`, `activity.ts`, `tournaments.ts`, `health.ts` : une fonction par bloc, chacune `(period) => Promise<…>`, requêtes Prisma compatibles SQLite et Postgres (`count`, `groupBy`, `findMany` + agrégation en mémoire pour les visiteurs distincts par jour).
- `vercel.ts` : appel de l'API Web Analytics (`count` + `aggregate by=route limit=10`, `since` = max(début, maintenant − 30 j)), réponse validée par Zod, `{ status: "unconfigured" } | { status: "error" } | { status: "ok", … }`.
- `index.ts` : `Promise.all` des blocs ; seul Vercel peut échouer sans faire échouer la réponse.
Réponse validée côté client par `adminStatisticsSchema` (`api-responses.ts`).
Comptes actifs : `Session` dont `expiresAt − 400 j ≥ début`, comptés par `userId` distinct.
Activité « lignes de collection » : `CollectionItem.updatedAt` dans la période (pas de `createdAt` : ajout et modification confondus, libellé en conséquence).

### 6. Interface
Page `src/app/[locale]/admin/statistiques/page.tsx` (`privateMetadata`), composant client `src/components/admin-stats/AdminStatistics.tsx` (chargement, période, refus) et un composant par bloc ; style des panneaux existants (`panelClass`). Courbe des pages vues : petit histogramme SVG maison (`DailyBars.tsx`), une barre par jour, sans dépendance. Grille `sm:grid-cols-2`, blocs empilés sur mobile. Période dans l'URL (`?jours=7`) pour pouvoir recharger. Textes dans un nouveau bloc i18n `adminStats` (5 langues), chemin ajouté à `pathnames` (`/admin/statistiques` dans toutes les langues, comme `/admin/boutiques`).

### 7. Jeton Vercel
Jeton créé à la main sur vercel.com/account/tokens (nom `stats-admin`, expiration 1 an : la CLI ne peut pas créer de jeton, 403), ajouté en variable d'environnement `VERCEL_ANALYTICS_TOKEN` (Production uniquement) avec `VERCEL_ANALYTICS_PROJECT_ID` et `VERCEL_ANALYTICS_TEAM_SLUG` (nom court de l’équipe, accepté par l’API en paramètre `slug` ; sert aussi au lien Speed Insights construit côté serveur). En local, absent : bloc « non configuré ».

## Risques / compromis

- **Coût en base (Supabase Free)** : une écriture par page vue, plus un `upsert` du sel → sel mis en cache en mémoire par jour dans l'instance. Index sur `createdAt` et `day`.
- **Empreinte approximative** : IP partagées (NAT) fusionnent des visiteurs ; changement de réseau mobile en double un autre. Acceptable pour un ordre de grandeur.
- **Bloqueurs** : certains bloquent les requêtes nommées « stats » ; chemin `/api/stats/view` gardé mais les chiffres sont un minimum (comme Vercel).
- **Jeton à portée d'équipe** : un jeton Vercel donne accès à tout le compte. Il reste serveur, n'est jamais renvoyé dans une réponse, et expire dans un an (à renouveler : noté dans la mémoire du projet).
- **Robots exécutant JavaScript** non déclarés : comptés. Acceptable.

## Plan de migration

Changement de schéma additif (deux tables) : `db push` du build de production sans perte. Arrêt pour accord avant la fusion (règle du projet). Retour arrière : retirer le composant de collecte ; les tables peuvent rester.
