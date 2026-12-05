# Tasks

## 1. Logique pure

- [x] 1.1 `playOrder(entries, cardsById)` dans `src/lib/deck-play.ts` (tri `compareDeckLines` ; inconnues retirées) — vérifié par `tests/unit/deck-play.test.ts` (scénarios « Ordre des cartes », « Carte en trois exemplaires »)
- [x] 1.2 `cardFace(card, printings, language, translations)` dans le même fichier (officielle → traduction du site → anglais, impression française sans image propre) — vérifié par `tests/unit/deck-play.test.ts` (scénarios de « Texte et image selon la langue »)
- [x] 1.3 Préférence `playLanguages` dans `src/lib/preferences.ts` et `PreferencesProvider` (défaut en/fr, normalisation : deux langues connues et différentes) et fonction d'échange quand on choisit la langue de l'autre côté — vérifié par un test unitaire de `normalizePreferences` et de l'échange

## 2. Visionneuse

- [x] 2.1 `DeckPlayer` (`src/components/decks/play/DeckPlayer.tsx`) : modale `useModal`, carte courante (image, nom, type, coût/puissance/RAM, `RulesText`, ×N, position), boutons précédente/suivante, flèches clavier, glissement, Échap — vérifié par typecheck et essai dans l'app locale
- [x] 2.2 Bascule de langue (bouton + touche L), mentions « traduction du site » / « texte anglais », chargement à la demande des traductions de/es/it — vérifié dans l'app locale (fr, puis de)
- [x] 2.3 Panneau « Langues » : deux sélecteurs des 5 langues, mémorisés via `usePreferences` — vérifié dans l'app locale (réglage conservé après rechargement)
- [x] 2.4 `PlayDeckButton` (`src/components/decks/play/PlayDeckButton.tsx`) : catalogue via `useCollection` ou `requestCatalog()`, `DeckPlayer` en `dynamic`, désactivé si aucune carte connue, message traduit si le catalogue est indisponible — vérifié par typecheck
- [x] 2.5 Textes de l'interface (bloc `decks`, clés `play.*`) en fr, en, de, es, it, glossaire respecté — vérifié par `npx vitest run tests/unit/i18n-messages.test.ts tests/unit/i18n-rules-terms.test.ts`

## 3. Branchement sur les vues

- [x] 3.1 Bouton dans l'en-tête de `DeckEditor`, de `MetaDeckView` (méta + starters) et de `SharedDeckView` — vérifié dans l'app locale sur les trois vues, en visiteur pour méta et partagé
- [x] 3.2 Tests e2e (`tests/e2e/meta-decks.spec.ts` et `decks.spec.ts`, qui créent déjà les decks de test) : visiteur sur un deck méta → Play → carte suivante → bascule fr → Échap (desktop + Pixel) — vérifié par `npm run verify`
- [x] 3.3 Captures desktop et mobile de la visionneuse ouverte (deck méta, en anglais puis en français) et de l'en-tête d'un deck avec le bouton — regardées

## Workflow follow-up

- Relecture par l'agent `relecteur`, puis archivage du change (`opsx:archive`).
- Commit, train de livraison et `/livrer` (niveau `complet`, preview testée).
