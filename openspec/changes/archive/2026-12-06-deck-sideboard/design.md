# Design

## Context

Un deck, c'est une ligne `Deck` et des lignes `DeckCard` (clé `[deckId, cardId]`, `quantity`). PATCH `/api/decks/[id]` remplace toute la liste. La validité est calculée à l'affichage par `analyzeDeck` (`src/lib/deck-rules.ts`) : un deck peut rester un brouillon non valide. Plusieurs lecteurs utilisent `DeckCard` sans connaître le sideboard : mode Play, liste des decks, partage, image OG.

## Goals / Non-Goals

**Goals :**
- Ajouter le sideboard sans changer le sens des données existantes de `DeckCard`.
- Concentrer les règles (7 exemplaires, pas de Legend, 3 exemplaires au total) dans `deck-rules.ts`, testées en unitaire.

**Non-Goals :**
- Sideboard des decks méta et préconstruits, et de l'image OG du partage.
- Simuler les échanges deck ↔ sideboard entre deux parties.

## Decisions

### Table `DeckSideboardCard` plutôt qu'une colonne sur `DeckCard`
Le modèle est identique à `DeckCard` : `deckId`, `cardId`, `quantity`, `@@id([deckId, cardId])`, `@@index([cardId])`, cascades. La relation s'appelle `Deck.sideboard`.
- Alternative écartée : une colonne `sideboardQuantity` sur `DeckCard`. Une carte présente seulement en sideboard aurait une ligne `quantity = 0`. Chaque lecteur actuel (Play, partage, OG, complétion) devrait alors filtrer ces lignes, avec un risque d'oubli.
- Ajouter une table ne détruit rien : `db push` en production passe sans perte de données.

### Règles dures côté serveur, règles de légalité à l'affichage
- Côté serveur, la règle est dure : Zod limite `sideboard` à 7 exemplaires au total (une `quantity` de 1 à 3 par ligne). `resolveCards` refuse les Legends dans le sideboard (`fail("decks.sideboardLegend")`).
- Les 3 exemplaires deck et sideboard confondus restent une règle de légalité, comme les copies du deck : l'éditeur bloque l'ajout, `analyzeDeck` signale le dépassement, et le serveur accepte le brouillon. C'est cohérent avec le deck principal, qui accepte déjà jusqu'à 9 exemplaires.

### `analyzeDeck(entries, cardsById, sideboard)`
- Le troisième paramètre est obligatoire : chaque appelant décide explicitement. La fonction renvoie en plus `sideboard: DeckLine[]` et `sideboardCount`.
- Le problème `copies` porte la quantité totale (deck et sideboard). Une carte non légale du sideboard donne `not-legal`.
- Pas de contrôle de RAM sur le sideboard : la RAM dépend des Legends, et le sideboard n'entre en jeu qu'après un échange.
- Les entrées inconnues ou les Legends du sideboard (anciens enregistrements, cas impossibles en principe) sont ignorées.

### Cartes manquantes
`sideboardShortfall(sideboard, main, printingsByCard, owned)` réutilise `deckShortfall` avec une possession réduite des exemplaires déjà pris par le deck principal. `ShortfallPanel` reçoit ce second `Shortfall` et l'affiche dans une sous-section « Sideboard », sur fond et bordure en accent `cyan`. Le deck garde ses couleurs. La copie et la liste de souhaits fusionnent les deux listes.

### Texte
- `deckToText(lines, sideboard)` ajoute `\n\nSideboard:\n…` quand le sideboard n'est pas vide.
- `parseDeckText` bascule en mode sideboard à la ligne `^(sideboard|side|réserve)\s*:?$` (insensible à la casse et aux accents via `normalizeText`). Elle renvoie `{ entries, sideboard, unmatched }`. Dans le sideboard, une Legend va dans `unmatched`, et la quantité est plafonnée pour que le total ne dépasse pas 7. Le reste est éliminé : le serveur refuserait la requête entière.

### API et client
- `deckCreateSchema`, `deckPatchSchema` : champ `sideboard` facultatif. Sans ce champ, le sideboard existant ne change pas (comme `cards`).
- `deckSchema` (`api-responses.ts`) ajoute `sideboard`, avec la valeur par défaut `[]` pour les copies en cache enregistrées avant le changement.
- `useDeckSaver` envoie `{ cards, sideboard }` ensemble à chaque changement de l'un ou de l'autre. La règle du total se vérifie alors sur un état cohérent.
- Éditeur : nouveau composant `deck-editor/SideboardList.tsx`, sous `DeckCardList`. `CardPreview` affiche un second compteur « Sideboard » (le `Stepper` existant). `blockReason` du deck et `sideboardBlockReason` se fondent sur le total deck + sideboard.

### Partage
`loadSharedDeck` lit `sideboard`. `summarizeSharedDeck(cards, sideboard, catalog)` produit `analysis.sideboard` et un texte qui contient le sideboard. `SharedDeckView` affiche une section « Sideboard · n » après les groupes. « Copier dans mes decks » envoie aussi `sideboard`. L'image OG ne change pas : elle ne lit que `cards`.

## Risks / Trade-offs

- [Copie en cache du client sans `sideboard`] → valeur par défaut `[]` dans le schéma client. Test unitaire du schéma.
- [Taille de `DeckEditor.tsx` (350 lignes)] → la logique de blocage et de quantités du sideboard va dans un petit hook `use-deck-entries.ts` (état deck + sideboard, raisons de blocage). L'éditeur ne grossit pas.
- [Le seuil de 7 en dur dans Zod et dans les règles] → constante unique `DECK_RULES.sideboard`, importée par le schéma Zod.

## Migration Plan

- `db push` au build de production crée la table vide. Tous les decks existants ont un sideboard vide.
- Retour arrière : revenir au commit précédent. La table reste en base sans être lue, et aucune donnée existante n'est touchée.
