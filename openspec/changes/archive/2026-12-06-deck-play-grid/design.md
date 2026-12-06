# Design

## Context

Le mode Play livré (change `2026-12-05-deck-play-mode`) est une modale carte par carte (`DeckPlayer`) ouverte par `PlayDeckButton`, présent dans `DeckEditor`, `MetaDeckView` (composant serveur, decks méta et starters) et `SharedDeckView`. La logique pure (`playOrder`, `cardFace`, `withPlayLanguage` dans `src/lib/deck-play.ts`), la préférence `playLanguages`, `useCardTranslations` et `PlayLanguagePanel` restent valables.

La FAQ officielle (`src/lib/rules-faq/card-faq.ts`, JSON de ~70 ko, sans dépendance serveur) n'est aujourd'hui affichée que par la fiche publique (`src/components/public-site/CardFaq.tsx`, composant serveur qui contient `FaqText` / `FaqList`).

## Goals / Non-Goals

**Goals:**
- Un seul mécanisme pour « remplacer la page par la table de jeu » dans les trois vues, y compris la vue serveur `MetaDeckView`.
- Revenir de la table de jeu sans perdre l'état de l'éditeur.
- Rien de plus au premier chargement des pages de deck (table de jeu, FAQ et traductions chargées à la demande).

**Non-Goals:**
- Adresse propre au mode Play (pas de paramètre d'URL, pas d'entrée d'historique) : le bouton « Quitter » suffit.
- Suivi de partie (cartes jouées, pioche, compteurs).

## Decisions

1. **`DeckPlayArea` (client) enveloppe le contenu de chaque vue** et fournit un contexte `{ start, status, disabled }` ; `PlayDeckButton` (dans l'en-tête de la vue) appelle `start()`. En mode Play, les enfants restent montés mais masqués (classe `hidden`) et la table de jeu s'affiche à leur place : l'éditeur garde recherche, onglet et défilement. Alternative écartée : paramètre `?play` dans l'URL — rendrait dynamique la page méta (statique, régénérée chaque heure) et passerait par le routeur.
2. **Catalogue** : chargé par `DeckPlayArea.start()` comme aujourd'hui (`useCollection().catalog`, sinon `requestCatalog()`), erreur affichée sous le bouton.
3. **Table de jeu `DeckPlayTable`** (chargée en `dynamic`) : barre (titre du deck, bascule de langue, réglage de la paire, « Quitter »), puis sections par type. Sections : groupement par `cardType` des lignes de `playOrder` (déjà triées type, coût, couleur, nom) ; titres en anglais comme la liste de l'éditeur (`Unit`, `Gear`, `Program`), « Legends » et « Autres cartes » via les clés existantes `decks.legends` / `decks.otherCards`. Grille 2 colonnes (téléphone), 3, puis 4 / 5 sur grand écran : effet imprimé lisible.
4. **`cardFace` gagne `imageInLanguage`** (l'image vient d'une impression de la langue active, ou la langue est l'anglais) : la grille écrit l'effet sous l'image seulement quand il est faux.
5. **Fiche de jeu `PlayCardDialog`** : `useModal`, contenu de l'ancienne `DeckPlayer` (image, stats, `RulesText`, mention) + mots-clés, tags, couleur, ×N, FAQ. Navigation voisine : flèches clavier, boutons, glissement (seuils de l'éditeur). Le focus revient à la carte de la grille (comportement de `useModal`).
6. **FAQ** : `card-faq` importé par `PlayCardDialog`, donc dans le morceau de `DeckPlayTable` chargé à la demande au clic sur « Play » (pas dans la page) ; `cardFaq(slug)` + `gameFaqFor(card.rulesText)` (texte anglais de la carte). `FaqText` / `FaqList` sortis de `public-site/CardFaq.tsx` vers `src/components/FaqList.tsx`, partagés par les deux fiches. Titres traduits dans `decks.play` (bloc envoyé au navigateur).
7. **Touche L** : écoutée par la table de jeu (hors champs de saisie), active aussi fiche ouverte.
8. **Retraits** : `DeckPlayer.tsx` et ses clés devenues inutiles (`play.navigation`, `play.title` si non réutilisée).

## Risks / Trade-offs

- [Grille de 40-50 cartes en images d'origine, lourde sur mobile] → miniatures (`CardImage`, srcset) dans la grille, `loading="lazy"` ; image d'origine seulement dans la fiche.
- [Vue méta serveur qui enveloppe son contenu dans un composant client] → le contenu reste rendu côté serveur et passé en `children` (règle des composants).
- [Mode Play ouvert puis navigation arrière du navigateur] → quitte la page du deck (pas d'historique propre), accepté.
