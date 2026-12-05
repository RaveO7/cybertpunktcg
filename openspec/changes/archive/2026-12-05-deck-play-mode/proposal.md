# Proposal

## Why

En partie (ou pour apprendre un deck), un joueur veut passer en revue les cartes d'un deck une à une, en grand, avec leur effet lisible, et pouvoir basculer d'un geste entre deux langues (texte officiel anglais ↔ sa langue) pour comprendre une carte ou la nommer à un adversaire étranger. Aujourd'hui il faut ouvrir les fiches une par une, dans la seule langue de l'interface.

## What Changes

- Bouton « Play » sur toutes les vues d'un deck : mes decks (éditeur), decks méta, starter decks, deck partagé par lien.
- Visionneuse plein écran : chaque carte distincte une fois, dans un ordre fixe (Legends puis par type), grande image + nom + effet + « ×N » ; navigation par flèches, clavier et glissement.
- Bascule de langue en un geste entre deux langues : image et texte de l'impression officielle dans cette langue si elle existe, sinon traduction du site du texte d'effet (image anglaise), sinon texte anglais signalé comme tel.
- Paire de langues réglable dans le mode Play parmi les 5 langues du site, mémorisée sur l'appareil ; anglais ↔ français par défaut.
- Textes de l'interface dans les 5 langues.

## Capabilities

### New Capabilities
- `decks/play`: mode Play d'un deck — visionneuse carte par carte, bascule et paire de langues.

### Modified Capabilities
(aucune)

## Impact

- Composants : nouvelle visionneuse dans `src/components/decks/play/`, bouton ajouté à `DeckEditor`, `MetaDeckView` (méta + starters) et `SharedDeckView`.
- Préférences locales (`src/lib/preferences.ts`) : nouvelle préférence de paire de langues.
- Traductions de texte de règles `src/i18n/cards/<langue>.json` chargées côté navigateur à la demande (allemand, espagnol, italien).
- Aucune API ni schéma de base modifié ; catalogue client existant réutilisé.
