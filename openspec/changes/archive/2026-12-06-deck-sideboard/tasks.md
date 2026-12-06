# Tasks

## 1. Base de données

- [x] 1.1 Ajouter le modèle `DeckSideboardCard` et la relation `Deck.sideboard` / `Card.deckSideboardCards` dans `prisma/schema.prisma` (skill `changement-schema`), puis `node scripts/prisma.mjs db push` en local. Vérifier : `generate` OK et table présente dans `data/collection.db`.

## 2. Règles (module pur)

- [x] 2.1 `DECK_RULES.sideboard = 7`, `analyzeDeck(entries, cardsById, sideboard)` (lignes et compte du sideboard, copies totales, non légale) ; appelants mis à jour. Vérifier : nouveaux cas dans `tests/unit/deck-rules.test.ts` (deck valide + 7 en sideboard, 3+1 = problème copies, Legend du sideboard ignorée).
- [x] 2.2 `sideboardShortfall` (possession comptée d'abord pour le deck). Vérifier : test unitaire « possède 2, deck 2, side 1 → 1 manquante ».
- [x] 2.3 `deckToText(lines, sideboard)` et `parseDeckText` avec section sideboard (en-têtes `Sideboard`, `Side`, `Réserve` ; Legend refusée ; plafond 7). Vérifier : tests unitaires aller-retour et en-têtes.

## 3. API et service

- [x] 3.1 Schémas Zod `sideboard` (1–3 par ligne, total ≤ 7) dans `src/lib/api-schemas/decks.ts`, `deckSchema` client avec `sideboard` par défaut `[]`. Vérifier : `tests/unit/deck-sideboard-schemas.test.ts` (ancienne copie en cache sans `sideboard` lue, 7 acceptés, 8 refusés).
- [x] 3.2 `src/lib/decks.ts` : lecture, création et remplacement du sideboard dans la même transaction ; Legend refusée. Messages d'erreur `api` (`decks.sideboardTooMany`, `decks.sideboardLegend`) dans les 5 langues. Vérifier : `tests/db/decks.test.ts` (création avec sideboard, PATCH qui remplace, PATCH sans `sideboard` qui le garde, 8 exemplaires → 400, Legend → 400, deck d'autrui refusé).

## 4. Éditeur

- [x] 4.1 Hook `src/components/decks/use-deck-entries.ts` (état deck + sideboard, raisons de blocage sur le total) et sauvegarde `{ cards, sideboard }`. Vérifier : typecheck et essai dans l'app.
- [x] 4.2 Composant `deck-editor/SideboardList.tsx` (compteur n/7, quantités modifiables, état vide) et second compteur « Sideboard » dans `CardPreview`. Textes dans les 5 langues. Vérifier : essai dans l'app (ajout, retrait, 8e refusé, Legend refusée) + captures desktop et Pixel de `fr/decks?deck=…`.
- [x] 4.3 Export/import : `ExportPanel` et `ImportPanel` passent le sideboard. Vérifier : essai aller-retour dans l'app.
- [x] 4.4 `ShortfallPanel` : sous-section Sideboard distincte (libellé + accent cyan), copie et liste de souhaits incluant le sideboard. Vérifier : capture desktop et mobile avec une carte de sideboard manquante.
- [x] 4.5 `DeckList` : analyse avec le sideboard (validité), complétion inchangée (deck principal). Vérifier : typecheck.

## 5. Partage

- [x] 5.1 `loadSharedDeck` et `summarizeSharedDeck` avec sideboard ; section « Sideboard · n » dans `SharedDeckView` ; « Copier dans mes decks » envoie le sideboard. Vérifier : `tests/db/deck-share.test.ts` (sideboard lu par le lien) + capture d'une page partagée (desktop + Pixel).

## 6. Intégration

- [x] 6.1 `npx vitest run tests/unit/i18n-messages.test.ts` vert (5 langues, mêmes variables) et e2e decks existants verts via le hook `verify`.

## Workflow follow-up

- Archiver le change (`opsx:archive`) après relecture, puis livrer (`/livrer`) — accord demandé avant fusion (schéma Prisma).
