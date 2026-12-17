---
name: guide-deck
description: Guide complet d'un deck par simulation en matchs Bo3 (modes rapide, normal, long), publié en tableau de bord (artifact) sur le modèle du guide « Smasher / Padre / V » — matchups contre le méta (ou contre un seul deck visé), versions du deck testées et liste recommandée, plan de jeu tour par tour, mains de départ et mulligan, adversaire par adversaire, pièges, side deck de 7 cartes. À utiliser quand je donne un nom de deck et demande son guide, sa simulation, son étude, « refais le guide pour <deck> », « mon deck contre <deck> », « avec mes cartes ». Argument : le nom du deck (deck d'un joueur en production, ou archétype méta comme « Dexter / Saburo / Smasher »), et éventuellement le deck visé.
---

Deck demandé : $ARGUMENTS

Seules questions permises : le **mode** s'il n'est pas dans la demande, et un nom de deck ambigu (plusieurs decks trouvés), avec la liste des candidats. Les deux en une seule fois.

## 0. Mode

Si la demande ne dit pas « rapide », « normal » ou « long », demander (outil de questions, recommandation en premier) :
- **normal** (recommandé, ≈ 2 h) : guide publiable ;
- **rapide** (≈ 5 min) : voir vite comment se joue un deck, chiffres indicatifs ;
- **long** (≈ 6 h) : construction poussée, IA forte avec 4 fois plus de simulations.

`npm run sim -- guide` sans `--mode` affiche la table à jour des modes et durées.

## 1. Simulation

Depuis le dossier `simulateur/` du dossier principal du projet (rien n'est modifié dans le dépôt, aucun worktree nécessaire), en arrière-plan. Première fois : `npm install` dans `simulateur/`, et `simulateur/.env` avec `SIM_DATABASE_URL` (adresse de la base de production, lue en lecture seule) :

```
npm run sim -- guide --deck "<nom>" --mode <mode> --out <scratchpad>/guide-<slug>
```

- Le deck est cherché par nom dans les decks des joueurs en **production, en lecture seule** (nom exact, sinon un seul nom qui contient la recherche), puis parmi les archétypes méta. « Deck introuvable : plusieurs decks correspondent… » : me demander lequel (la liste donne l'identifiant et la date de chaque deck ; deux joueurs peuvent avoir un deck du même nom), relancer avec `--deck <id>`.
- Adversaires : les archétypes méta de la production, mis à jour chaque jour par le site (un représentant par trio de Legends).
- `--deck` accepte aussi un lien de l'app ou un identifiant : un deck méta précis (`https://cybertpunktcg.vercel.app/en/decks/meta/<id>`) ou un deck de joueur.
- `--collection <e-mail ou id du joueur>` : « seulement avec mes cartes », « il me manque des cartes » — si le deck contient des exemplaires que le joueur n'a pas, ils sont d'abord **remplacés** un par un par la carte possédée qui gagne le plus (étape 0 ; jeu de données `remplacements` : carte sortie, raison `manquante`/`retirée`, remplaçant, victoires, 5 meilleures options ; `resume.json` → `remplacements`). À montrer en tête du tableau de bord.
- `--retirer "1 Pyramid Song; 3 Towerfall; 1 Nocturne OP55 N1"` : « enlève … », « sans … », « -1 … » — exemplaires que le joueur veut sortir du deck (séparateur `;`, nombre facultatif = 1, nom sans casse ni ponctuation). Ils sont remplacés à l'étape 0 comme les cartes manquantes, par les meilleures cartes permises (possédées avec `--collection`) ; une carte retirée n'est jamais reproposée. Nom absent du deck ou trop d'exemplaires : la commande le dit et s'arrête. Puis optimisation et side limités aux cartes de sa collection en production (lecture seule), au plus les exemplaires possédés. Le compte de l'utilisateur est l'admin propriétaire des decks « Adam Smasher / … » (id `cmuk0meq60007vb0w41w7b29y`).
- `--contre "<deck visé>"` : « contre tel deck », « comparé à » — duel ciblé : ce deck (deck d'un joueur en production ou archétype méta, cherché comme `--deck`) est le **seul adversaire** de tout le guide (matchups, versions, mains et mulligan, plan de jeu, side de 7 cartes dédié). Titre du tableau de bord : « <deck> contre <deck visé> » ; l'onglet Méta n'a alors qu'un adversaire, le présenter comme un duel.
- `--echelle x` remplace l'échelle du mode (essai technique seulement).
- **Format** : tout se joue en matchs Bo3, comme en tournoi. Partie 1 sans rien savoir du deck adverse (liste déduite des cartes vues parmi les decks méta connus) ; parties 2 et 3 en connaissant sa liste, avec le side appliqué selon le trio adverse ; le perdant choisit qui commence la suivante (la place mesurée la meilleure, `premier-joueur.json`). Matchs par paires miroirs : chaque deck commence la moitié des parties 1, sur le même tirage.
- **Deux IA** : l'IA rapide joue les étapes de volume (étude, versions, mains, calcul du side) ; l'IA publiée joue l'étude de jeu finale et la validation du side. L'IA publiée est l'IA forte (`simulateur/src/ia-forte.json` : Monte-Carlo, avec réseaux si adoptés) en modes normal et long, l'IA rapide en mode rapide ou sans IA forte adoptée. `resume.json` et le jeu de données de méthode disent laquelle a joué.
- Étapes affichées : 1 étude de la liste (matchups, classement toutes rondes, cartes, combos, Go Solo, optimisation), 2 versions du deck (échanges de l'optimisation cumulés), 3 mains de départ, 4 calcul du side (IA rapide), 5 étude de jeu de la version recommandée par l'IA publiée, sans puis avec side.

Sortie dans le dossier `--out` :
- `donnees/*.json` : un fichier par jeu de données du tableau de bord, mêmes noms et colonnes que le modèle (les ids `g_*` désignent la version recommandée). Les matchups portent en plus, par adversaire : `matchs` (nombre de matchs Bo3), `victoires` (% de matchs gagnés), `partie_1` (% de parties 1 gagnées, à l'aveugle) et `parties_2_3` (% des parties 2 et 3, liste connue et side). Les afficher : l'écart partie 1 / parties 2-3 montre ce que vaut la surprise et ce qu'apporte le side.
- `visuels.json` : cartes à montrer (Legends, liste par type avec écarts `+1`/`−2`/`nouveau`, 5 cartes clés, carte de chaque tour, mains d'exemple, side, Legends et Units menaçantes de chaque adversaire) ; `cards` donne pour chaque slug son nom et son image dans `images/`.
- `resume.json` : source du deck, version recommandée et ses changements, victoires avant/après, cartes repères (Units clés, Legends à Go Solo), images manquantes.
- `resultats.json`, `tableaux.md`, `partie-*.txt` : l'étude brute de la liste d'origine.

Si la version recommandée est la liste d'origine (aucun échange ne gagne 1 point), le dire dans le guide : l'onglet « Versions » montre les essais, sans recommandation.

## 2. Tableau de bord

Modèle : l'artifact « Smasher / Padre / V — guide du deck par simulation » (slug `fe7565d9-e3c2-42d1-ae37-83cbd2a58e8d`, type tableau de bord). Ne jamais le modifier : il sert de patron.

1. `guide` avec l'intention `other`, puis créer un nouveau tableau de bord du même type, titre « <Legends> — guide du deck par simulation » (Legends de `resume.json`). Lire les références du type qu'il demande (pages, one-writer, design-defaults).
2. Lire le modèle : `db_list` des collections `datasets` (titres, descriptions) et `files` (page : `index.html`, `style.css`, `cp.css`, `guide.js`, `cartes.js`, `side.js`…), `dash/meta`.
3. Envoyer avec `upload_asset` chaque `donnees/*.json` et chaque image de `images/` (plusieurs fichiers par appel).
4. Écrire en un `batch` : `dash/meta` (`lang: "fr"`), un `datasets/<id>` par fichier (`kind: "file"`, `format: "json"`, `fixed: true`, `updated: {at: <heure actuelle ISO>, by: "Claude (simulateur)"}`, titre et description du modèle avec les nombres de parties et d'adversaires de ce run), puis les fichiers de la page copiés du modèle et adaptés :
   - `cartes.js` : remplacer l'objet `D` par `visuels.json` (champ `u` de chaque carte = URL `/_blob/…` de son image envoyée, `n` = nom).
   - `index.html` et scripts : tout texte propre au deck Smasher (titre, Legends, noms de cartes, conseils, « version G ») est réécrit pour ce deck **à partir des chiffres des jeux de données uniquement** ; « version G » devient « version recommandée ». Chaque nombre du texte reste un élément marqué (`data-source`, `data-field`, `data-row`/`data-where`) ; aucun conseil sans chiffre qui le porte.
   - Garder les ids des parties et les onglets ; supprimer une section dont le jeu de données est vide (pas de Legend à Go Solo, pas de side utile…).
5. Lire `data/users/me/check` et `runs` jusqu'à `passed`, corriger ce qu'ils signalent.

## 3. Compte rendu

Trois phrases : ce que montre le guide (victoires en matchs Bo3 de la liste et de la recommandée, principaux changements), ce qui est supposé (mode et IA publiée, même IA des deux côtés, méta de la production, écart < 2 points = marge d'erreur), et que tous ceux qui ouvrent le tableau de bord lisent ses fichiers joints. Puis le lien. Les numéros de version des fichiers et le détail des étapes, seulement si je les demande.

## Limites à rappeler dans l'onglet Méthode

- Format Bo3 : victoires en % de matchs ; partie 1 à l'aveugle, parties 2 et 3 avec la liste adverse connue et le side.
- IA publiée (mode, IA rapide ou forte, simulations par décision) : celle de `resume.json`. L'IA forte cherche sur son tour et le tour adverse suivant, pas au-delà : les écarts entre decks sont plus fiables que les pourcentages absolus.
- Information cachée : la main et la pioche adverses sont tirées au sort à chaque décision (déterminisation) ; en partie 1, la liste adverse est déduite des cartes vues parmi les decks méta connus, ou supposée à partir des couleurs vues.
- Cartes non codées (`UNSUPPORTED` de `simulateur/src/cards.ts`), inactives ou « not-legal » : jamais proposées par l'optimisation ni le side ; si le deck en contient, le signaler.
- IA rapide : l'IA en place complète (poids, blocages, mulligan, dé de Gig) de `simulateur/src/poids-appris.json`, la même des deux côtés ; l'onglet Apprentissage montre son entraînement et son taux contre l'IA précédente.
- Un trio de Legends du méta n'est représenté que par sa liste la plus jouée.
