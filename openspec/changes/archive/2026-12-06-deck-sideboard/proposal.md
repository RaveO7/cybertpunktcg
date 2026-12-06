# Proposal

## Why

En tournoi, un joueur peut avoir un sideboard (réserve) de 7 cartes au plus. Il les échange avec des cartes de son deck entre deux parties. Aujourd'hui l'éditeur de decks ne connaît que le deck principal : impossible de préparer, partager ou compléter un sideboard dans l'application.

## What Changes

- Chaque deck enregistré a un sideboard facultatif : 7 exemplaires au plus, sans Legend.
- Une carte ne peut pas dépasser 3 exemplaires, deck principal et sideboard confondus. L'éditeur refuse l'ajout, et un deck importé qui dépasse est signalé non valide.
- Dans l'éditeur (bureau et téléphone), le sideboard a son propre panneau avec un compteur « n/7 ». On ajoute une carte au sideboard depuis sa fiche (aperçu), et on la retire depuis le panneau.
- L'export texte ajoute une section `Sideboard` après le deck. L'import reconnaît cette section et remplace le deck et le sideboard.
- La page publique d'un deck partagé affiche le sideboard, et sa liste texte le contient. « Copier dans mes decks » copie aussi le sideboard.
- Le récapitulatif des cartes manquantes affiche à part, avec une couleur et un libellé propres, les cartes manquantes du sideboard et leur coût. La copie de la liste et l'ajout à la liste de souhaits les incluent.
- Inchangés : le mode Play (deck principal seulement), la barre de complétion de la liste des decks (deck principal), les decks méta et préconstruits (sans sideboard).

## Capabilities

### New Capabilities
- `decks/sideboard` : sideboard d'un deck. Règles (taille, Legends, exemplaires), édition, export/import texte et cartes manquantes du sideboard.

### Modified Capabilities
- `decks/sharing` : la page publique montre le sideboard ; la copie d'un deck partagé emporte le sideboard.

## Impact

- Base : nouvelle table `DeckSideboardCard`, dans le même format que `DeckCard`, supprimée en cascade avec le deck ou la carte. C'est un ajout pur, non destructif pour la production.
- API `/api/decks` (POST, PATCH) : nouveau champ `sideboard`. Les réponses `deck` le contiennent.
- Code : `src/lib/deck-rules.ts`, `src/lib/decks.ts`, `src/lib/deck-share.ts`, `src/lib/api-schemas/decks.ts`, `src/lib/api-responses.ts`. Composants de `src/components/decks/` : éditeur, panneaux d'export/import, récapitulatif, page partagée, liste des decks.
- Traductions : 5 langues (bloc `decks`, messages d'erreur d'API).
