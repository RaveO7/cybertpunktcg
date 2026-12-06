# Tasks

## 1. Logique

- [x] 1.1 `cardFace` renvoie `imageInLanguage` ; regroupement des lignes de `playOrder` en sections par type (`playSections`) dans `src/lib/deck-play.ts` — vérifié par `tests/unit/deck-play.test.ts` (scénarios « Grille en allemand », « Grille en français officiel », « Carte en trois exemplaires », « Tri dans une section »)

## 2. Table de jeu

- [x] 2.1 `DeckPlayArea` (contexte, chargement du catalogue, contenu masqué) et `PlayDeckButton` relié au contexte — vérifié par typecheck et essai local (retour à l'éditeur avec la même recherche)
- [x] 2.2 `DeckPlayTable` : barre (bascule, paire, Quitter, touche L) et grille par sections, ×N, effet sous l'image hors langue de l'image — vérifié par captures desktop + mobile (en, fr, de)
- [x] 2.3 `FaqList` partagé (`src/components/FaqList.tsx`) utilisé par la fiche publique — vérifié par typecheck et capture d'une fiche publique avec FAQ
- [x] 2.4 `PlayCardDialog` : fiche de jeu (image, effet, caractéristiques, mots-clés, tags, ×N, FAQ chargée avec la table), voisines par flèches / boutons / glissement, Échap rend le focus à la carte — vérifié par essai local et capture desktop + mobile
- [x] 2.5 Retrait de `DeckPlayer` et des clés inutiles ; nouvelles clés `decks.play.*` en fr, en, de, es, it — vérifié par `npx vitest run tests/unit/i18n-messages.test.ts tests/unit/i18n-rules-terms.test.ts`

## 3. Branchement et tests

- [x] 3.1 `DeckPlayArea` autour du contenu de `DeckEditor`, `MetaDeckView` et `SharedDeckView` — vérifié dans l'app locale sur les trois vues
- [x] 3.2 e2e : `meta-decks.spec.ts` (visiteur : Play → grille par sections, ×N, bascule FR, fiche + carte voisine + Échap, Quitter) et `decks.spec.ts` (éditeur et lien partagé : Play puis Quitter) sur desktop + Pixel — vérifié par `npm run verify`

## Workflow follow-up

- Relecture (`relecteur`), archivage (`opsx:archive`), commit et `/livrer` (niveau complet).
