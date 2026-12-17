# Conception

## Contexte

Le robot quotidien (`src/lib/meta-decks/run.ts`) écrit déjà :
- `MetaEvent` : `slug`, `kind`, `name`, `date`, `sourceUrl` et `importedAt` ;
- `MetaDeckAppearance` : `placement` et les statistiques LJD ;
- `MetaDeck` et ses `MetaDeckCard`.

`kind` vaut `weekly`, `tournament`, `season` ou `ljd`. LJD est un rapport unique, `ljd-meta-classee`, mis à jour à chaque passage.

L'onglet `/decks/meta` est indexé depuis la PR #220. Les pages de deck (`/decks/meta/[id]`) restent en noindex.

## Objectifs / hors objectifs

**Objectifs** :
- une page par rapport, générée sans intervention ;
- un index des rapports ;
- l'évolution d'un rapport à l'autre ;
- un fil RSS par langue ;
- le sitemap.

Le tout sans changement de schéma et avec le même code en SQLite et en Postgres.

**Hors objectifs** :
- texte rédactionnel ;
- guides de deck ;
- image de partage dédiée (l'image par défaut du site est utilisée) ;
- publication sur les réseaux sociaux ;
- indexation des pages de deck.

## Décisions

### Routes

| Route | Fichier |
|---|---|
| `/decks/meta/rapports` | `src/app/[locale]/decks/meta/rapports/page.tsx` |
| `/decks/meta/rapports/[slug]` | `src/app/[locale]/decks/meta/rapports/[slug]/page.tsx` |

- Le chemin est le même dans toutes les langues, comme `/decks/meta`. On évite ainsi un deuxième jeu de chemins traduits pour une section qui n'en a pas.
- Le segment statique `rapports` est prioritaire sur `[id]` dans le routeur. Aucun id de deck (un cuid) ne peut valoir `rapports`.
- Les deux routes sont ajoutées à `routing.ts` et à `PUBLIC_ROUTES` (`metaReports`, `metaReport`).
- Le slug d'URL est celui de la source (`weekly-meta-2026-w48`). Il est déjà unique, stable et lisible.
- Rendu : `revalidate = 3600`, comme les pages de deck et les carrefours. L'import est quotidien.

### Fil RSS

Le fil est servi par `src/app/rss/meta/[file]/route.ts`, à l'adresse `/rss/meta/<langue>.xml`. Le matcher du proxy ignore les chemins avec extension, donc next-intl ne les réécrit pas.
- Une langue inconnue renvoie 404.
- Le XML est écrit à la main avec échappement : aucune dépendance ajoutée.
- `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400`.
- Les pages déclarent le fil par `alternates.types["application/rss+xml"]`, qu'il faut ajouter à l'appel de `pageMetadata`. Si cela demande une option nouvelle, elle reste générique (`feeds`), car elle sert aux deux pages.

### Découpage du code

`src/lib/meta-decks/reports.ts` contient la lecture en base :
- `listMetaReports(db)` : rapports avec page (`kind != "ljd"`), triés par date décroissante, avec les Legends du 1er ;
- `getMetaReport(db, slug, language)` : le rapport, ses classements (deck, Legends, cartes du deck principal), le rapport précédent et le suivant du même type, et les archétypes du rapport précédent.

`src/lib/meta-decks/report-summary.ts` contient les fonctions pures, testées unitairement :
- `archetypeKey(legends)` : noms des Legends triés et joints. Une Legend en deux versions compte par son nom ;
- `summarizeArchetypes(rows)` : nombre de decks et meilleure place ;
- `topCards(rows, limit)` : hors Legends, hors sideboard, cartes du catalogue seulement, triées par nombre de decks puis moyenne d'exemplaires puis nom ;
- `compareArchetypes(current, previous)` : `{ entered, left, moved: { key, from, to } }`.

`reportTitle(report, t)` construit le titre :
- un hebdomadaire est reconnu à son slug `weekly-meta-AAAA-wNN` et devient « Méta de la semaine NN — AAAA » par traduction ;
- les autres types gardent le nom de l'événement, qui est un nom propre et n'est pas traduit.

Les composants vont dans `src/components/decks/meta/reports/` : `ReportRanking`, `ReportArchetypes`, `ReportTopCards`, `ReportEvolution`, `ReportNav`. Ce sont des composants serveur, sans état client.
- Les visuels des Legends réutilisent ceux des cartes de deck existantes (`deckLegends`, `imagePath` des miniatures).
- La mise en page suit `/decks/meta` : largeur maximale de 1100 px, une colonne sur mobile, grille sur desktop.

### Référencement

- `pageMetadata({ page: { key: "metaReport", params: { slug } }, type: "article" })`.
- La description est générée, par exemple « Top 10 du 28 nov. 2026 : 1er Adam Smasher / Saburo / V, 6 archétypes, cartes les plus jouées. »
- Sitemap : `localized("metaReports", {}, maxImportedAt)` et une entrée par rapport, datée par `importedAt`. Cette date sert aussi au mécanisme IndexNow existant, qui signale les entrées modifiées.
- Données structurées : un fil d'Ariane (`breadcrumbLd`) sur la page d'un rapport, rien de plus.

### Liens vers les cartes

Le lien pointe vers `localizedPath("card", locale, { slug })`. La fiche existe dans chaque langue, même quand elle n'est pas traduite. Les fiches de cartes scellées ne peuvent pas apparaître : elles ne sont jamais dans un deck.

## Risques / compromis

- **Peu de rapports en base** (5 en local, une poignée de plus en production) → pages minces au début. Atténuation : chaque page comporte classement, archétypes, cartes et évolution. Le nombre de pages croît d'au moins une par semaine.
- **Contenu proche entre langues** (noms de cartes en anglais) → libellés et dates traduits, hreflang déclarés. C'est le même compromis que les carrefours de cartes.
- **Disparition de la source** (une page de rapport retirée chez la source) → nos données restent. La page continue d'exister avec son lien source, qui peut devenir mort. C'est acceptable.
- **Requêtes** : un rapport compte 8 à 10 decks de 40 à 50 lignes, soit deux requêtes par page plus le précédent et le suivant. C'est négligeable avec le cache d'une heure.

## Plan de déploiement

Aucune migration. Livraison en niveau `complet` (branche `feat/`) : preview testée en lecture seule, puis production. Après la mise en ligne, il faudra demander l'indexation de l'index dans Search Console (manipulation manuelle de l'utilisateur).
