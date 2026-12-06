# Proposal

## Why

Le premier mode Play (une carte à la fois) ne sert pas en partie : le joueur veut voir tout son deck d'un coup, en cartes assez grandes pour lire leur effet, et n'ouvrir le détail d'une carte que s'il en a besoin.

## What Changes

- **BREAKING** (comportement) : « Play » ne lance plus une visionneuse carte par carte ; il transforme la page du deck en « table de jeu » : grille de grandes cartes rangées par type puis coût, une image par carte avec badge « ×N ».
- Barre du mode Play : bascule de langue (toute la grille change), réglage de la paire de langues, bouton « Quitter le mode Play » qui rend la page du deck telle qu'elle était.
- Clic sur une carte : fiche de jeu en fenêtre (grande image, effet, caractéristiques, mots-clés et tags, exemplaires, FAQ officielle de la carte et de ses mots-clés), avec passage à la carte voisine.
- Mêmes vues qu'avant : mes decks, decks méta, starters, lien partagé ; visiteur compris.
- Retrait de la visionneuse carte par carte.

## Capabilities

### New Capabilities
(aucune)

### Modified Capabilities
- `decks/play`: la visionneuse carte par carte devient une grille du deck avec fiche de jeu au clic.

## Impact

- `src/components/decks/play/` : grille, barre, fiche de jeu ; `DeckPlayer` retiré.
- `DeckEditor`, `MetaDeckView`, `SharedDeckView` : contenu enveloppé pour être remplacé par la grille.
- FAQ officielle (`src/lib/rules-faq/card-faq.ts`) chargée à la demande côté navigateur ; affichage FAQ partagé avec la fiche publique.
- Textes `decks.play.*` (5 langues). Aucune API ni schéma modifié.
