---
name: meilleur-deck
description: Recherche par simulation du meilleur deck possible sans partir d'une liste — tous les trios de Legends permis criblés, évolution génétique des meilleurs (40 à 50 cartes, règles de construction de l'app), validation, side de 7 cartes — puis publication directe en tableau de bord (artifact). À utiliser pour « trouve le meilleur deck », « quel est le deck le plus fort », « relance la recherche du meilleur deck ». Argument optionnel : `--echelle 0.05` pour un essai, `--trios N`.
---

Options : $ARGUMENTS

Tout se fait sans me redemander.

## 1. Avant de lancer

- L'IA utilisée est l'IA en place (`scripts/simulateur/poids-appris.json`). Si je demande d'abord de l'entraîner : `npx tsx scripts/simulate-matchs.ts apprendre` (≈ 1 h, en arrière-plan). Le champion ne remplace l'IA en place que s'il la bat à plus de 55 % ; sinon il va dans `ia-candidate.json` (non suivi par Git). Une IA adoptée se livre (commit de `poids-appris.json`).
- Méta : archétypes de la base locale. Méta ancien → `npx tsx scripts/import-meta-decks.ts` d'abord, seulement si je l'ai demandé.

## 2. Recherche (≈ 3 h sur 20 cœurs ; essai `--echelle 0.05` ≈ 10 min, machine calme)

Depuis le dossier principal du projet, en arrière-plan :

```
npx tsx scripts/simulate-matchs.ts meilleur-deck --out <scratchpad>/meilleur-deck [--echelle 1] [--trios 8]
```

Étapes affichées : 1 criblage de tous les trios, 2 évolution des `--trios` meilleurs (une ligne par génération), 3 validation des 3 finalistes puis side.

Tout deck publié est contrôlé par `analyzeDeck` de l'app (3 Legends de noms distincts, 40 à 50 cartes, 3 exemplaires au plus deck + side, RAM, cartes légales) ; « Deck hors règles » = bug de la recherche, à corriger avant de publier. Cartes non codées (`UNSUPPORTED` de `scripts/simulateur/cards.ts`), inactives ou « not-legal » : jamais proposées.

Sortie dans `--out` :
- `donnees/*.json` : `trios` (classement du criblage, `retenu`), `generations` (meilleur et moyenne par trio et génération), `meilleur_deck` (Legends comprises), `liste_texte` (liste importable dans l'app, side compris), `matchups`, `side`, `side_plans`, `finalistes`, `methode`.
- `visuels.json` : `hero` (Legends), `deck` (par type : slug, exemplaires), `side`, `finalistes` (Legends de chacun), `cards` (nom et image de chaque slug dans `images/`).
- `resume.json` : Legends et victoires du meilleur deck, nombre de trios, IA, images manquantes.

## 3. Tableau de bord

Modèle : le tableau de bord « Meilleur deck par simulation » (slug `45550d84-72b8-40c6-8980-f04d86b9f4f2`). Sa page (`files/index.html`, `md.css`, `md.js`) lit les jeux de données par leur id ; seuls les fichiers de données et `files/cartes.js` changent d'un lancement à l'autre.

1. `guide` avec l'intention `other`, puis créer un tableau de bord du même type, titre « Meilleur deck par simulation — <Legends> » ; lire les références du type qu'il demande (pages, one-writer, design-defaults). Ne jamais modifier le modèle : il sert de patron.
2. Lire dans le modèle `db_list` des collections `datasets` et `files`.
3. `upload_asset` de chaque `donnees/*.json` et de chaque image de `images/` (25 fichiers par appel au plus).
4. Écrire (`db_write`, appels de moins de 64 Ko) : `dash/meta` (`lang: "fr"`), un `datasets/<id>` par fichier (`kind: "file"`, `format: "json"`, `fixed: true`, `updated: {at: <heure ISO>, by: "Claude (simulateur)"}`, titre et description du modèle avec les volumes de `methode`), `files/index.html`, `md.css` et `md.js` copiés du modèle, et `files/cartes.js` : `window.CARTES = { <slug>: { u: "/_blob/<id>" } }` pour chaque image envoyée.
5. Onglets du modèle :
   - **Meilleur deck** : Legends en grand, liste par type avec images, victoires et parties de validation, bouton « Copier la liste » (texte de `liste_texte`, à coller dans l'import de deck de l'app).
   - **Matchups** : barres par adversaire.
   - **Trios** : classement du criblage (les retenus mis en avant), finalistes.
   - **Évolution** : courbe du meilleur taux par génération, une série par trio retenu.
   - **Side** : 7 cartes avec images, gain par adversaire (`side_plans`).
   - **Méthode** : volumes, IA, cartes exclues, limites.
   Chaque nombre du texte est un élément marqué (`data-source`, `data-field`, `data-row`/`data-where`) ; aucun conseil sans chiffre qui le porte.
6. Lire `data/users/me/check` et `runs` jusqu'à `passed`, corriger ce qu'ils signalent (ils n'existent qu'une fois la page ouverte).

## 4. Compte rendu

Trois phrases : le meilleur deck trouvé (Legends, victoires sur la validation, trio suivant et écart), ce qui est supposé (IA identique des deux côtés, méta de la base locale, écart < 2 points = marge d'erreur), et que tous ceux qui ouvrent le tableau de bord lisent ses fichiers joints. Puis le lien.

## Limites à rappeler dans l'onglet Méthode

- L'IA ne planifie pas sur plusieurs tours : un deck qui demande un plan long est sous-estimé.
- Le criblage joue peu de parties par trio : un trio écarté de peu n'est pas forcément moins bon.
- Un trio fort qui dépend d'une carte non codée est invisible.
- Les decks sont optimisés contre le méta de la base locale et le panthéon de la recherche.
