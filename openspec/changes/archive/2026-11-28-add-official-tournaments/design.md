# Design

## Context

- L'annuaire (`src/lib/tournament/directory.ts`) lit `Tournament` avec des filtres SQL simples (pays, boîte englobante du rayon, dates…). Il calcule ensuite en mémoire la distance, les places restantes et le tri, avec une lecture plafonnée à 2 000 lignes. La liste est paginée par 50 et la carte limitée à 500 tournois.
- `PublicDirectory` (client) sert à la fois `/tournois/publics` et l'accueil des visiteurs (`embedded`). La carte passe par `LazyMap` → `MapView` (Leaflet, repères HTML, regroupement exact par emplacement).
- L'import des prix tourne dans `/api/cron/import-prices` (Vercel Cron, `CRON_SECRET`, `JobStatus`, `maxDuration` 300 s).
- Source observée le 2026-11-28 (API non documentée de netdeck.gg qui alimente cyberpunktcg.com, sans authentification) :
  - `GET https://api.netdeck.gg/api/cyberpunk/retailers/stores?lat=0&lng=0&radius=13000` renvoie les 4 791 boutiques du monde en un seul appel (1,6 Mo, ~1 s). Champs : `id` (uuid), `storeName`, `addressFormatted`, `lat`, `lng`, `placeId`, `socialWebsite`, `country` (ISO2, parfois `XX`).
  - `GET …/stores/<id>/events` renvoie `{ source: "melee", organizationLinked, events[] }`. Chaque événement contient `id`, `tournamentId`, `registrationUrl`, `name`, `startsAt` (ISO UTC), `timeZone` (IANA), `format` (`Constructed` | `Sealed` | `FreeForm` | null), `entryFee` (nombre ou null, sans devise), `playerCap`, `statusName` (`NotStarted` | `Started` | `Hidden` | `Canceled`) et `statusDescription`.
  - Volume : 9 453 événements, dont 7 216 ouverts, 12 en cours, 1 431 masqués et 794 annulés. La source ne renvoie aucun événement passé. La lecture des 4 791 boutiques prend ~62 s avec 25 requêtes en parallèle.

## Goals / Non-Goals

**Goals:**
- Import robuste, idempotent, qui ne casse jamais l'annuaire.
- Recherche mixte (site + officiels) aussi rapide qu'aujourd'hui, même sans filtre (≈ 7 000 lignes officielles).

**Non-Goals:**
- Pas de fiche, de JSON-LD ni de page SEO pour les tournois officiels.
- Pas de dédoublonnage entre un tournoi du site et le même tournoi publié sur Melee.
- Pas d'ajout des boutiques officielles à l'annuaire `/boutiques`.
- Pas de nombre d'inscrits : la source ne le donne pas.

## Decisions

1. **Deux tables dédiées** (`OfficialStore`, `OfficialEvent`) plutôt que des lignes `Tournament` marquées. `Tournament` porte des joueurs, des rondes et des organisateurs : y mêler des données importées compliquerait toutes ses requêtes et ses gardes d'accès. Les identifiants sont ceux de la source (uuid), ce qui rend l'import idempotent. `OfficialEvent` → `OfficialStore` en cascade. Index : `OfficialEvent(startsAt)`, `OfficialStore(lat, lng)`, `OfficialStore(country)`. Statut stocké : `open` | `started`. Prix en `entryFee Float?` + `currency String?` déduite du pays.
2. **Devise déduite du pays de la boutique**, par une table pays → devise limitée aux pays présents dans les données. Pays inconnu : montant affiché sans symbole. On n'invente aucune valeur, le montant est celui de la source.
3. **Import en deux temps** (`src/lib/official-events/`) : `client.ts` (fetch + Zod, délai de 15 s, User-Agent générique), `import.ts` (logique pure de rapprochement, testée) et `repository.ts` (écriture).
   - Lire les boutiques, puis vérifier la garde : liste lisible et au moins 50 % des boutiques déjà connues.
   - Lire les événements avec 20 requêtes en parallèle, et mémoriser les boutiques en échec.
   - Écrire en une transaction (délai de 120 s) :
     - supprimer les boutiques absentes de la liste ;
     - `createMany` pour les nouvelles boutiques, `update` pour celles dont un champ a changé (comparaison en mémoire) ;
     - pour les boutiques lues avec succès, `deleteMany` puis `createMany` de leurs événements, par lots de 1 000.

   Écrire tous les événements d'un coup plutôt que faire 9 000 `upsert` : quelques requêtes au lieu de milliers à travers le pooler Supabase.
4. **Route `/api/cron/import-official-events`** séparée de l'import des prix (durées indépendantes : un échec de l'un ne bloque pas l'autre). Elle est planifiée à `0 5 * * *` dans `vercel.json`, en même temps que l'import des prix (une seule actualisation par jour), avec `JobStatus` `import-official-events` (`recordJobSuccess` / `recordJobFailure`). La date affichée vient de `JobStatus.lastSuccessAt`. Un script `scripts/import-official-events.ts` lance le même import en local, sur SQLite.
5. **Recherche mixte** (`directory.ts`) : la réponse devient `entries: DirectoryEntry[]`, une union discriminée `{ source: "site", …PublicTournamentSummary } | { source: "official", …OfficialTournamentSummary }`.
   - Tri par date sans point : chaque source est lue triée en SQL avec `take = page × 50`, plus un `count`. Les deux listes sont fusionnées puis découpées. Résultat exact sans lire les 7 000 lignes.
   - Avec un point, et pour la carte : boîte englobante en SQL, puis distance et tri en mémoire. La lecture est plafonnée à 2 000 lignes côté site et 20 000 côté officiels, au-delà du volume mondial actuel (~7 000).
   - Les filtres non vérifiables (spec) court-circuitent la requête officielle.
6. **Carte en lieux** : avec `view=map`, l'API renvoie `places: { lat, lng, total, verified, entries (≤ 3) }[]`, regroupés côté serveur par coordonnées arrondies à 5 décimales, limités à 5 000 lieux. Sans filtre, cela fait environ 2 400 lieux × 3 entrées, soit ~400 Ko gzip, au lieu de 7 000 résumés complets. Le client ne regroupe plus.
7. **Grappes** : `leaflet.markercluster` 1.5.3 (stable, compatible Leaflet 1.9), appliqué dans `MapView` à toutes les cartes du site. Avec un seul repère, c'est sans effet. Le style des grappes reprend celui des repères existants (bordure cyan, police mono). Alternative écartée : un regroupement en grille fait maison, plus de code pour le même résultat.
8. **« Voir plus »** : le client garde la liste accumulée et demande `page = n + 1` à l'API, qui accepte toujours `page`. Le paramètre `page` disparaît de l'URL de la page : un lien partagé ouvre les 50 premiers. Changer un filtre remplace la liste.
9. **Carte de tournoi officiel** (`OfficialTournamentCard`) : un lien `<a target="_blank" rel="noopener noreferrer">` vers `registrationUrl`, avec le badge « Officiel » (même style que le badge vérifié, couleur cyan) et le libellé du format traduit (`Constructed` → « Construit », `Sealed` → « Scellé », `FreeForm` → « Libre »).
10. **Validation** : `registrationUrl` doit être en `https://melee.gg/`, sinon l'événement est ignoré. Cela évite d'afficher un lien arbitraire venu d'une source non maîtrisée.

## Risks / Trade-offs

- [L'API change ou bloque les appels serveur] → La validation Zod échoue, l'import est noté en échec et les données de la veille restent. Les échecs répétés remontent par `JobStatus`, comme pour les prix.
- [La source renvoie une liste tronquée] → Avec la garde des 50 %, rien n'est supprimé.
- [Durée de l'import sur Vercel (~60–90 s)] → `maxDuration` 300 s. Les requêtes sont limitées à 20 en parallèle, ce qui ménage la source.
- [Tournois officiels sans prix, ou devise approximative] → « Prix non communiqué » quand il n'y a pas de prix. La devise vient du pays, et un pays inconnu donne le montant seul.
- [Doublons site/Melee] → Accepté (hors périmètre). Le filtre de source permet de les séparer.
- [Poids de la carte mondiale] → Réponse en lieux (3 entrées au plus par lieu, résumé réduit au nom, à la date et au lien).
- [Base des fuseaux horaires du serveur plus ancienne que celle du navigateur (ex. Alberta en 2026)] → L'heure d'un tournoi officiel peut différer d'une heure entre le rendu serveur et le navigateur. `suppressHydrationWarning` sur cette seule date : c'est la valeur du navigateur qui s'affiche.

## Migration Plan

- Changement de schéma additif (nouvelles tables) : accord de l'utilisateur requis avant la fusion (règle du projet). Le build de production lance `db push`.
- Après le déploiement, les tables sont vides jusqu'au premier passage du cron : lancer l'import une fois en production juste après la fusion (appel authentifié à la route).
- Retour arrière : retirer la route et l'entrée cron. Les tables peuvent rester sans effet.
