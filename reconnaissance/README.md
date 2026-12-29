# Petit réseau des cartes floues

Reconnaît le dessin d'une carte trop petite ou trop floue pour la recherche par détails
(`src/lib/card-recognition/recognize.ts`). Page Évaluation : nomme les cartes que cette recherche a ratées quand il est sûr de lui, sinon propose.
Tourne dans le navigateur (`src/lib/card-recognition/blurry-card-net.ts`) : aucune photo n'est envoyée pour l'utiliser.

## Réentraîner

À faire quand des cartes ont été ajoutées, ou quand assez de corrections ont été récoltées.

1. Installation, une seule fois : voir `requirements.txt`.
2. Corrections des membres (facultatif) : `npx tsx scripts/export-corrections.ts` les écrit dans `data/corrections/`.
   **Les relire** et supprimer de `corrections.json` celles qui sont fausses.
3. `python reconnaissance/entrainer.py` : ≈ 20 min sur processeur ; `--minutes 5` suffit sans doute avec une carte NVIDIA.
   Écrit `public/card-net.bin`. `--reprendre` : part du dernier entraînement (mêmes cartes seulement).
4. `npx vitest run tests/unit/blurry-card-net.test.ts`, puis livraison habituelle.

## Fonctionnement

- `cartes.py` : images du catalogue regroupées par dessin (langues et éditions confondues : une photo floue ne les
  distingue pas), puis abîmées au hasard : angle, perspective, reflets, brillance arc-en-ciel, pochette, flou, taille, carte en partie cachée,
  JPEG. Une correction sur cinq est gardée pour l'examen, jamais montrée à l'entraînement.
- `reseau.py` : réseau de ≈ 0,6 million de poids, et son export en octets.
- `entrainer.py` : entraînement, examen sur les corrections gardées, export.

Les cartes à l'envers ou sur le côté sont essayées par la page, dans les quatre sens.

# Lecture de l'édition (tampon, numéro et langue)

Deux tirages d'une même carte ont le même dessin. Seuls trois endroits les distinguent, chacun lu par son petit réseau
(`src/lib/card-recognition/read-edition.ts`) une fois la carte localisée :

- le **tampon**, sous la RAM : aucun, β, WTNC 2026, Brawl Champ, Judge, Showdown Champ, Edgerunner (Regional, Finalist, Champion) ;
- le **numéro**, étiquette jaune en bas à gauche : `025` retail, `B025` beta, `α019` alpha ;
- la **langue**, sur le titre et le texte : anglais ou français. Le réseau retient surtout les cartes du catalogue
  (98 % sur elles, ≈ 70 % sur des cartes jamais montrées) : le réentraîner à chaque ajout de cartes.

Tampon et édition sont lus séparément : la beta ordinaire n'a pas de tampon, le gros β est celui de l'avant-première.
Ce que lisent les réseaux pèse ensuite sur le choix du tirage (`select-printings.ts`) ; illisible, il ne change rien.

## Réentraîner

À faire quand des cartes ont été ajoutées (`tests/unit/read-edition.test.ts` échoue sinon) :

1. `npx tsx --env-file=.env scripts/export-test-fixtures.ts` : le catalogue d'entraînement est `tests/fixtures/catalog.json`.
2. Nouveau tampon, ou nouvelle extension tamponnée : le déclarer dans `TAMPONS` et `_tampon` de `editions.py`.
3. `python reconnaissance/entrainer_editions.py --zones stamp --minutes 10`, `--zones number --minutes 40`,
   `--zones language --minutes 20` (carte NVIDIA utilisée si PyTorch la trouve). Sauvegarde chaque minute dans
   `data/entrainement/` : après un arrêt, relancer la même commande reprend où il en était.
   `--examen` : mesure sur une carte sur huit jamais montrée, sans rien écrire.

Essai sans gain (décembre 2026) pour les petites cartes du numéro : moitié des exemples entre 85 et 230 px, préfixe compté
trois fois, 60 min. Beta et retail de 90 à 160 px : 81 % → 82 % ; cartes jamais montrées de plus de 480 px, après 20 min :
numéro entier 69 % → 45 %. Non gardé.

Essai sans gain (décembre 2026) pour les alpha : 32 % des exemples au lieu de 18 %, étiquette posée huit fois sur dix sur une
autre carte, 20 min. Neuf alpha jamais montrées, 110 à 160 px : préfixe 89 % → 92 % ; mais retail 93 % → 91 %, et rien de mieux
au-dessus de 230 px. Seule A030 (illustrée) y échoue vraiment sans avoir été apprise. Non gardé.

# Essai sur de vraies annonces

1. Quelques annonces dans `data/annonces/` : skill `leboncoin` (une dizaine au plus, une par une), ou « Ajouter une annonce » sur la page
   ci-dessous pour Vinted et les autres, dont les conditions interdisent la collecte automatique.
2. `npx tsx scripts/annonces/index.ts` : premier tour sur les photos seules, second avec le titre et la description.
3. `npx tsx scripts/annonces/corriger.ts`, puis http://localhost:3210 : cartes en doute une par une, puis confirmation des autres et bilan.

Réponses dans `data/annonces/<id>/reponses.json`, cartes redressées dans `cartes/` : jamais dans Git (photos des vendeurs).
