# Design

## Context

Trois composants affichent un deck : `DeckEditor` (mes decks, catalogue complet en props), `MetaDeckView` (decks méta et starters, composant serveur ; `DeckCardGallery` charge le catalogue au premier clic via `requestCatalog()` pour un visiteur) et `SharedDeckView` (lien de partage, lignes `analysis.legends/main`). Tous savent produire une liste `{ cardId, quantity }`.

Le catalogue client (`CatalogDTO`) contient pour chaque carte le texte anglais (`card.rulesText`) et, par impression, `language`, `imagePath`, `localizedName`, `printedRulesText` : les impressions françaises officielles y sont. Les traductions du site (de, es, it) sont dans `src/i18n/cards/<langue>.json` (~50 ko chacune), lues aujourd'hui seulement côté serveur (SEO) par `loadCardTranslations` / `translatedRulesText` de `src/i18n/cards.ts`, qui n'ont aucune dépendance serveur.

Les préférences locales passent par `PreferencesProvider` / `src/lib/preferences.ts` (localStorage `cptcg-preferences`, normalisation champ par champ).

## Goals / Non-Goals

**Goals:**
- Un seul composant de visionneuse, branché sur les trois vues par un bouton.
- Résolution de la version d'une carte dans une langue en fonction pure, testée.
- Aucun coût au premier chargement des pages de deck : visionneuse et traductions chargées au clic.

**Non-Goals:**
- Simulation de partie (pioche, main, compteurs), mélange.
- Traduction des noms de cartes en de/es/it (seul le texte d'effet est traduit par le site).
- Synchronisation de la paire de langues entre appareils (pas de champ en base).

## Decisions

1. **`PlayDeckButton` + `DeckPlayer` chargé en `dynamic`** (`src/components/decks/play/`). Le bouton reçoit `cards: DeckEntry[]` ; au clic il obtient le catalogue (`useCollection().catalog`, sinon `requestCatalog()` comme `DeckCardGallery`), puis monte `DeckPlayer`. Même motif que `DeckCardGallery` → pas de nouveau chemin de chargement. Alternative écartée : passer le catalogue depuis chaque vue (le serveur de `MetaDeckView` n'a pas de catalogue client).
2. **Ordre : fonction pure `playOrder(entries, cardsById)`** dans `src/lib/deck-play.ts` (à côté de `deck-rules.ts`) : tri par `compareDeckLines` existant (type, coût, couleur, nom), comme la liste et l export texte ; cartes inconnues ou hors deck retirées. Un ordre commun plutôt que l'ordre propre à chaque vue : les vues ont des regroupements différents et la spec doit être testable.
3. **Résolution par langue : fonction pure `cardFace(card, printings, language, translations)`** → `{ name, imagePath, rulesText, source: "official" | "site" | "english" }`. Impression officielle de la langue (avec `printedRulesText` ou `localizedName`) d'abord ; sinon impression anglaise d'image propre (même choix que `useDeckCatalog().preview`) + `translatedRulesText` ; sinon texte anglais. Pour l'anglais, `source = "official"`. Réutilise `translatedRulesText` ; pas de modification de `resolveRulesText` (dont le comportement sert la fiche carte).
4. **Traductions du site côté client** : `loadCardTranslations(locale)` existant, appelé à l'activation d'une langue de/es/it (import dynamique → morceau JSON séparé, mis en cache par le navigateur ; servi par le service worker hors ligne s'il l'a vu). Pendant le chargement, le texte anglais reste affiché. Le JSON est du code versionné du dépôt (pas une donnée externe) : pas de validation Zod ajoutée.
5. **Préférence `playLanguages: [Locale, Locale]`** ajoutée à `UserPreferences` (défaut `["en", "fr"]`), normalisée dans `normalizePreferences` (deux langues connues et différentes, sinon défaut) et comparée dans `preferencesEqual`. Réglage dans la visionneuse : deux `<select>` dans un petit panneau « Langues ». Choisir pour un côté la langue de l'autre côté les échange.
6. **Fenêtre modale** : `useModal` existant (focus, Échap, retour du focus). Glissement : gestionnaire tactile local (seuils de `DeckEditor` : 60 px, horizontal ≥ 1,5 × vertical) ; pas d'extraction d'un hook partagé tant qu'un seul autre appelant différent existe.
7. **Rendu** : `CardImage` pour l'image, `RulesText` pour l'effet (mots-clés et icônes comme la fiche). Mise en page : image à gauche et texte à droite sur ordinateur ; image en haut et effet dessous sur téléphone, barre du bas (précédente · position · bascule · suivante) atteignable au pouce, au-dessus de la barre de navigation (`--app-bottom-nav`).

## Risks / Trade-offs

- [Impression française sans image propre (dos de carte)] → on garde l'image anglaise mais le nom et l'effet français ; test dédié.
- [Traduction du site périmée (texte anglais modifié)] → `translatedRulesText` renvoie null → texte anglais signalé.
- [Hors ligne, langue de/es/it jamais chargée] → `loadCardTranslations` renvoie un dictionnaire vide : texte anglais avec la mention « texte anglais », le joueur voit pourquoi.
- [`DeckEditor` à 345 lignes] → ajout limité au bouton (une ligne d'import, un élément).
