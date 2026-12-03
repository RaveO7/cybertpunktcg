# Design : decks méta

## Contexte

- Source : cyberpunk-tcg-sim.online. robots.txt : `User-agent: *` → `Allow: /`, sauf `/api/`, `/dashboard`, `/metrics` ; plans du site `/sitemap.xml` et `/meta/sitemap.xml` ; `Content-Signal: search=yes, ai-train=no, use=reference`. Les agents d'IA (`Claude-User`, `ClaudeBot`…) sont interdits : Claude n'accède jamais au site, ni directement ni par un navigateur automatisé. Le robot de l'application, lui, s'identifie honnêtement et relève de `*`.
- Structure des pages non observée par Claude. D'après la session du 2026-12-03 : cartes lues via l'`alt` des images, quantités « 2× ». L'analyseur est donc écrit sur des **pages enregistrées par l'utilisateur** (script `--dump`), puis ajusté.
- Modèle existant à suivre : `src/lib/official-events/` (source / mapping / import, résultat typé `ok | error`, `JobStatus`, cron Bearer).
- Complétion existante : `deckShortfall`, `ownedCopiesByCard` (`src/lib/deck-rules.ts`), noms de cartes : `parseDeckText` (même normalisation).

## Décisions

### Récupération
- `fetch` + identité `APP_USER_AGENT`, une page à la fois, 1 s entre deux requêtes, au plus 40 pages par passage (rattrapage de l'historique sur plusieurs jours, `maxDuration` 300 s).
- Découverte par `/meta/sitemap.xml` (déclaré dans le robots.txt) : pages `/meta/<slug>` ; le type (hebdo, tournoi, saison) est lu dans la page. Le robots.txt est relu à chaque passage : un chemin interdit pour `*` n'est pas demandé.
- Pas de Puppeteer : les pages enregistrées par l'utilisateur montrent que les listes sont dans le HTML servi.
- Réponse non 200 → `{ status: "error" }`, rien n'est écrit pour ce passage.

### Analyse (fonction pure, testée sur `tests/fixtures/meta-decks/*.html`)
- Plan du site : `parseSitemap` / `classifyMetaUrl` (source.ts).
- `parseMetaPage(html, slug)` → `{ kind, name, date, decks: [{ placement, cards: [{ code, quantity }] }] }`. Type et date lus dans l'en-tête du rapport (« Weekly meta snapshot », « Tournament report », « Ranked season report ») ; nom dans le fil d'Ariane ; classement juste avant chaque liste ; liste prise dans le lien « Open in deck builder » (`deck=cb-<carte>:<quantité>`, Legends comprises ; réserve ignorée). Le bloc « Champion » (liste sans rang) est ignoré. Aucun champ joueur n'est extrait, aucune bibliothèque d'analyse HTML.
- Les extraits de test sont produits par `--dump` / `--fixtures` : textes libres et paramètre `name` du lien vidés, aucun pseudo versionné.
- Validation Zod de la forme extraite ; page sans deck → erreur.

### Rapprochement des cartes
- `cb-<slug>` du site = `Card.slug` ; sinon clé `normalizeText` sans espaces de « Nom Sous-titre » (accents : « les-elemens » ↔ « les-e-le-mens »), si une seule carte correspond. Introuvable → ligne `unknownName`.
- Les Legends (archétype) sont déduites du catalogue (`isLegend`), pas du HTML.

### Stockage (Prisma, SQLite + Postgres)
- `MetaEvent` : `slug` unique, `kind`, `name`, `date`, `sourceUrl`, `importedAt`.
- `MetaDeck` : `fingerprint` unique (hash SHA-256 de la liste triée `cardId|nomInconnu:quantité`), `lastPlacedAt`, `appearances` (compteur dénormalisé pour le tri).
- `MetaDeckCard` : `deckId`, `cardId?`, `unknownName?`, `quantity`.
- `MetaDeckAppearance` : `deckId`, `eventId`, `placement`, unique `(eventId, placement)`.
- Réimport d'un événement : ses apparitions sont remplacées (transaction), compteurs recalculés, decks sans apparition supprimés.
- Aucune donnée d'utilisateur : tables publiques, pas de `userId`.

### Exposition
- Page serveur `/decks/meta`, ouverte aux visiteurs (AppFrame) mais non indexée comme les autres écrans de l'app : lit les decks en base (24 par page, « Afficher plus » via `?pages=`, tri `recent` | `played` via `?sort=`), passe des objets simples à un composant client.
- Composant client : session vérifiée si le cookie indicateur est présent ; si connecté, `useCollection()` + `requireCatalog()` → `ownedCopiesByCard` + `deckShortfall` ; barre + `filter: grayscale(part manquante)` sur le visuel.
- Onglets « Mes decks / Méta » : liens entre `/decks` et `/decks/meta` (la page Mes decks reste privée).
- Copie : `onCreate` existant (`POST /api/decks` avec `cards`), nom = archétype.
- Composant `DeckCompletion` partagé (liste Mes decks + Méta), sur la barre `Bar` du tableau de bord ; part possédée `ownedShare` (deck-rules).

### Lancement
- Cron Vercel `/api/cron/import-meta-decks` à 05:30 UTC, Bearer `CRON_SECRET`, `JobStatus` `meta-decks-import`.
- Script `scripts/import-meta-decks.ts` lancé par l'utilisateur : `--dump` (enregistre les pages brutes dans `tests/fixtures/meta-decks/`, sans analyse), `--dry-run` (analyse et affiche le rapport sans écrire), sans option : import dans la base de `DATABASE_URL` (le hook bloque la prod).

## Risques
- Cloudflare peut refuser les IP de Vercel même pour un robot autorisé → import en échec, visible dans le journal ; on ne contourne pas.
- Structure HTML inconnue avant le `--dump` : l'analyse est la dernière tâche de cœur, faite sur pages réelles.
- Noms de cartes divergents (accents, tirets) → cartes inconnues ; le rapport `--dry-run` les liste pour ajuster la normalisation.
