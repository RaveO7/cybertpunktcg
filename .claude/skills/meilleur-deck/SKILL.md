---
name: meilleur-deck
description: Recherche par simulation (matchs Bo3, modes rapide, normal, long) du meilleur deck possible sans partir d'une liste — tous les trios de Legends permis criblés, évolution génétique des meilleurs (40 à 50 cartes, règles de construction de l'app), validation, side de 7 cartes — puis publication directe en tableau de bord (artifact). À utiliser pour « trouve le meilleur deck », « quel est le deck le plus fort », « relance la recherche du meilleur deck », « le meilleur deck avec mes cartes ». Argument optionnel : le mode (`rapide`, `normal`, `long`), `--trios N`, « avec ma collection ».
---

Options : $ARGUMENTS

Seule question permise : le **mode**, s'il n'est pas dans les options. Sinon, tout se fait sans me redemander.

## 1. Avant de lancer

- **Mode** (outil de questions, recommandation en premier) : **normal** (recommandé, ≈ 4 h) ; **rapide** (≈ 10 min, chiffres indicatifs) ; **long** (≈ 10 h, recherche poussée, IA forte avec 4 fois plus de simulations). `npm run sim -- meilleur-deck` sans `--mode` affiche la table à jour.
- **Deux IA** : l'IA rapide (`simulateur/src/poids-appris.json`) joue le criblage, l'évolution et le calcul du side ; l'IA publiée joue la validation des finalistes et les matchups publiés. L'IA publiée est l'IA forte (`simulateur/src/ia-forte.json`) en modes normal et long, l'IA rapide en mode rapide ou sans IA forte adoptée. Entraîner l'une ou l'autre : skill `entrainer-ia`, seulement si je le demande.
- **Format** : matchs Bo3. Partie 1 sans connaître le deck adverse, parties 2 et 3 avec sa liste connue et le side appliqué selon le trio adverse ; le perdant choisit qui commence la suivante (la place mesurée la meilleure, `premier-joueur.json`). Matchs par paires miroirs : chaque deck commence la moitié des parties 1, sur le même tirage.
- Méta : archétypes de la production, mis à jour chaque jour par le site.

## 2. Recherche (machine calme)

Depuis le dossier `simulateur/` du dossier principal du projet, en arrière-plan (première fois : `npm install` et `simulateur/.env`, voir la skill `guide-deck`) :

```
npm run sim -- meilleur-deck --mode <mode> --out <scratchpad>/meilleur-deck [--trios 8]
```

`--echelle x` et `--trios n` remplacent les volumes du mode.

« Avec mes cartes », « ma collection » : ajouter `--collection cmuk0meq60007vb0w41w7b29y` (compte de l'utilisateur, ou l'e-mail/id d'un autre joueur s'il le donne). Seuls les trios de Legends possédés qui permettent 40 cartes sont criblés ; decks et side ne prennent que des cartes possédées, au plus les exemplaires de la collection. `methode` et `resume.json` le disent (`cartes`) ; titre du tableau de bord : « Meilleur deck avec ta collection — <Legends> ». Aucun trio possible : la commande le dit et s'arrête. Étapes affichées : 1 criblage de tous les trios, 2 évolution des `--trios` meilleurs (une ligne par génération), 3 validation des 3 finalistes par l'IA publiée, puis side et matchups publiés (sans puis avec side).

Tout deck publié est contrôlé par les règles de construction du simulateur (`simulateur/src/regles-deck.ts`, alignées sur celles de l'app) (3 Legends de noms distincts, 40 à 50 cartes, 3 exemplaires au plus deck + side, RAM, cartes légales) ; « Deck hors règles » = bug de la recherche, à corriger avant de publier. Cartes non codées (`UNSUPPORTED` de `simulateur/src/cards.ts`), inactives ou « not-legal » : jamais proposées.

Sortie dans `--out` :
- `donnees/*.json` : `trios` (classement du criblage, `retenu`), `generations` (meilleur et moyenne par trio et génération), `meilleur_deck` (Legends comprises), `liste_texte` (liste importable dans l'app, side compris), `matchups`, `side`, `side_plans`, `finalistes`, `methode`. Les matchups portent par adversaire `matchs` (nombre de matchs Bo3), `victoires` (% de matchs gagnés), `partie_1` (% des parties 1, à l'aveugle), `parties_2_3` (% des parties 2 et 3) et `side` (`oui` contre le méta, side appliqué ; `non` contre le panthéon de la recherche). `methode` liste le mode, le format et les deux IA.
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
   - **Matchups** : barres par adversaire (victoires en matchs), avec partie 1 et parties 2-3 côte à côte.
   - **Trios** : classement du criblage (les retenus mis en avant), finalistes.
   - **Évolution** : courbe du meilleur taux par génération, une série par trio retenu.
   - **Side** : 7 cartes avec images, gain par adversaire (`side_plans`).
   - **Méthode** : mode, format Bo3, IA de chaque étape, volumes, cartes exclues, limites.
   Chaque nombre du texte est un élément marqué (`data-source`, `data-field`, `data-row`/`data-where`) ; aucun conseil sans chiffre qui le porte.
6. Lire `data/users/me/check` et `runs` jusqu'à `passed`, corriger ce qu'ils signalent (ils n'existent qu'une fois la page ouverte).

## 4. Compte rendu

Trois phrases : le meilleur deck trouvé (Legends, victoires en matchs Bo3 sur la validation, trio suivant et écart), ce qui est supposé (mode et IA publiée, même IA des deux côtés, méta de la production, écart < 2 points = marge d'erreur), et que tous ceux qui ouvrent le tableau de bord lisent ses fichiers joints. Puis le lien.

## Limites à rappeler dans l'onglet Méthode

- Format Bo3 : victoires en % de matchs ; partie 1 à l'aveugle, parties 2 et 3 avec la liste adverse connue et le side.
- L'IA forte cherche sur son tour et le tour adverse suivant, l'IA rapide à un coup : un deck qui demande un plan long est sous-estimé.
- Information cachée : main et pioche adverses tirées au sort à chaque décision ; en partie 1, liste adverse déduite des cartes vues parmi les decks méta connus.
- Le criblage et l'évolution sont joués par l'IA rapide : un trio qui ne brille qu'avec un jeu plus fin peut être écarté tôt.
- Le criblage joue peu de parties par trio : un trio écarté de peu n'est pas forcément moins bon.
- Un trio fort qui dépend d'une carte non codée est invisible.
- Les decks sont optimisés contre le méta de la production et le panthéon de la recherche.
