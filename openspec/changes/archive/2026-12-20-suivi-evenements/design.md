# Design

## Context

Voir proposal.md (Why). Existant réutilisé :
- Pages vues maison : `POST /api/stats/view` (`sendBeacon`, Zod `pageViewSchema`, `rateLimit`, `isBot`, exclusion admin, `AUDIENCE_TRACKING=off`), `src/lib/audience/` (`routePath`, `deviceOf`, `utcDay`, `purgeAudience` appelé par le cron `import-prices`).
- Erreurs du navigateur : `src/instrumentation-client.ts` → `src/lib/client/error-reporting.ts` → `POST /api/client-errors` (journal, alerte, table `ClientError` 30 jours, bloc Santé).
- Statistiques admin : `src/lib/admin-stats/index.ts` (un calcul par bloc, en parallèle), `src/components/admin-stats/` (`AdminStatistics`, `SiteBlocks`, `StatParts`).
- La recherche et les filtres du catalogue s'exécutent dans le navigateur (`use-explorer-data.ts`) : seul le client sait le nombre de résultats.
- En-têtes : `X-Frame-Options: DENY` et `frame-ancestors 'none'` (`next.config.ts`).

## Goals / Non-Goals

Goals : données d'usage exploitables sans consentement, sans cookie, sans poids ajouté au premier chargement ; piles d'erreurs lisibles.

Non-Goals : enregistrement de sessions (replay), suivi d'un visiteur d'une page à l'autre, entonnoir par visiteur anonyme, clics d'achat CardNexus/eBay (chantier `feat/suivi-clics-cardnexus` d'une autre session), erreurs serveur dans Sentry.

## Decisions

### 1. Une table générique `UsageEvent`, pas une table par événement
`UsageEvent { id, createdAt, day, name, value, count?, locale, device, signedIn }`, index `[createdAt]` et `[name, createdAt]`. Les noms sont une liste fermée (`USAGE_EVENTS` + Zod `z.enum`). Alternative écartée : une table par type (plus de migrations à chaque ajout). Pas d'empreinte de visiteur : aucun classement n'en a besoin, et moins on garde, mieux c'est.

### 2. Événements client par `sendBeacon`, événements serveur dans la route
- Client (`search`, `filter`, `import` de deck) : `trackUsage(name, value, count?)` dans `src/lib/client/usage-events.ts`, `sendBeacon` vers `POST /api/stats/event` au repos du navigateur (`whenIdle`), comme `PageViewTracker`. Aucun `api()` : pas de réponse à lire, pas de Zod dans le client.
- Serveur (`collection-add`, `wishlist-add`, `import` de collection) : `recordUsageEvent()` appelé dans les routes existantes après la réussite, erreur → `reportError` sans faire échouer la requête. Plus fiable (pas de bloqueur de pub) et sans code client. L'appareil vient de l'agent utilisateur, admin et robots exclus par le même filtre.
- Filtre d'exclusion commun (`AUDIENCE_TRACKING`, robot, admin) extrait de `/api/stats/view` dans `src/lib/audience/` et réutilisé par les trois routes de réception.

### 3. Recherche et filtres : hook `useExplorerTracking(listFilters, resultCount)`
Dans `src/components/cards-explorer/`, minuterie de 1,5 s sur les filtres ; dédoublonnage par un `Set` de module (durée de vie de la page). Les filtres actifs se comparent aux valeurs par défaut de `defaultFilters()` pour ne compter que les valeurs ajoutées par le visiteur. Normalisation du terme : fonction pure testée.

### 4. Carte des clics : table `ClickSample`, lots envoyés au départ de la page
`ClickSample { id, createdAt, day, path, device, viewport, x (‰ de la largeur du document, entier), y (px), target, rage, dead }`, index `[path, createdAt]`.
- Composant `ClickTracker` monté à côté de `PageViewTracker` : écouteur `click` en phase de capture sur `document` (passif, aucun coût de rendu), tampon en mémoire de 50 clics, envoi par `sendBeacon` sur `pagehide`, `visibilitychange → hidden` et changement de chemin.
- `x` en proportion : la largeur varie d'un appareil à l'autre, la proportion se superpose mieux ; `y` en pixels : la hauteur dépend du contenu, pas de la fenêtre.
- Fonctions pures testées : classement de la cible (`link`/`button`/`field`/`other`), « non cliquable » (`closest('a,button,input,select,textarea,label,summary,[role=button],[role=link],[role=tab],[role=checkbox],[tabindex]')`), détection « répété ».
- Alternative écartée : Microsoft Clarity (consentement obligatoire, bandeau refusé) et consentement à la création de compte (un consentement lié à l'inscription n'est pas libre au sens du RGPD et ne couvrirait que les membres).

### 5. Page admin « Carte des clics » par `iframe` de même origine
`/admin/statistiques/clics` : choix de la page (classement des chemins les plus cliqués), de l'appareil (mobile 390 px / ordinateur 1280 px) et de la période. `iframe` de `/<langue><chemin>` à la largeur choisie, réduite à l'échelle de la colonne ; une couche `<canvas>` dessine les points (dégradé de chaleur, rage en rouge, non cliquable en contour). La hauteur de l'`iframe` suit celle du document (lecture de `contentDocument`, même origine). Les clics de l'admin dans le cadre ne sont pas enregistrés (admin exclu côté serveur). En-têtes passés à `frame-ancestors 'self'` + `X-Frame-Options: SAMEORIGIN` : la protection contre l'intégration par un tiers reste entière. Données : `GET /api/admin/click-map?days&path&device` (admin requis, 5 000 points au plus, les plus récents).

### 6. Sentry chargé à la première erreur
Dans `error-reporting.ts`, après l'envoi maison existant : si `NEXT_PUBLIC_SENTRY_DSN` est défini, `import("@sentry/browser")` (chunk séparé), `init({ dsn, release, defaultIntegrations: false, integrations: [dedupe, linkedErrors] , sendDefaultPii: false })` une fois, puis `captureException(error)`. Aucun coût tant qu'aucune erreur ne survient. Alternative écartée : `@sentry/nextjs` + `withSentryConfig` (injecte le SDK dans toutes les pages, enveloppe la config Next, pour un gain — erreurs serveur — hors périmètre).
- Source maps : `productionBrowserSourceMaps: true`, puis après `next build` le script `scripts/sentry-sourcemaps.mjs` : avec `SENTRY_AUTH_TOKEN`, `sentry-cli sourcemaps inject` puis `upload` (release = `VERCEL_GIT_COMMIT_SHA`) ; dans tous les cas, suppression des `.map` de `.next/static` pour qu'aucune ne soit servie. La `release` passée au SDK vient de `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA`.

### 7. Parcours calculé depuis la base
`src/lib/admin-stats/journey.ts` : comptes non admin créés dans la période ; `_count` de `collectionItems` (quantité > 0) et `decks` ; dernière activité = `max(session.expiresAt) − SESSION_MAX_AGE` (même règle que le bloc Comptes). Aucun nouveau suivi.

### 8. Bloc Usage
`src/lib/admin-stats/usage.ts` : `groupBy` sur `UsageEvent` (nom, valeur) ; cartes consultées = `PageView` dont le chemin commence par `/cartes/` (hors `/cartes` seul), slug → nom par le catalogue ; impressions ajoutées → nom de la carte par `printing.card`. Composant `UsageBlocks.tsx` dans `src/components/admin-stats/`, en réutilisant les listes classées de `StatParts`.

## Risks / Trade-offs

- [Carte des clics imprécise d'un écran à l'autre (contenu dynamique, largeurs différentes)] → filtre par appareil, largeur de référence par appareil, `viewport` gardé pour filtrer plus tard ; c'est une tendance, pas un relevé exact.
- [Volume : 50 clics × pages vues] → plafond par page, purge à 90 jours, index ; à 2 000 pages vues/jour ≈ 30 000 lignes/jour au pire, 2,7 M sur 90 jours : à surveiller sur Supabase Free (500 Mo). Si besoin, échantillonnage (1 page sur N) sans changer la spec du contenu.
- [Bloqueurs de pub qui coupent `/api/stats/*`] → événements clés (ajouts, imports de collection) enregistrés côté serveur.
- [Post-traitement des fichiers de build par `sentry-cli inject`] → étape exécutée après `next build`, essai local du build puis vérification de la preview ; échec du script sans jeton impossible (il ne fait alors que supprimer les `.map`).
- [Termes recherchés = texte libre] → normalisés, tronqués à 60 caractères, purgés à 90 jours, jamais reliés à un visiteur.
- [Cadre de même origine] → seul `'self'` autorisé ; aucun risque d'intégration tierce.

## Migration Plan

1. Schéma : ajout de `UsageEvent` et `ClickSample` (non destructeur) via la skill `changement-schema`, accord de l'utilisateur avant fusion (règle du projet).
2. Variables Sentry à créer par l'utilisateur sur Vercel (`NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`) ; sans elles, tout fonctionne sauf Sentry.
3. Retour arrière : retirer les composants de suivi suffit ; les tables peuvent rester vides.

## Open Questions

- Taux d'échantillonnage des clics si le volume pèse sur la base : décidé après deux semaines de mesures.
