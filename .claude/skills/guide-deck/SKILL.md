---
name: guide-deck
description: Guide complet d'un deck par simulation, publié en tableau de bord (artifact) sur le modèle du guide « Smasher / Padre / V » — matchups contre le méta, versions du deck testées et liste recommandée, plan de jeu tour par tour, mains de départ et mulligan, adversaire par adversaire, pièges, side deck de 7 cartes. À utiliser quand je donne un nom de deck et demande son guide, sa simulation, son étude, « refais le guide pour <deck> ». Argument : le nom du deck (deck d'un joueur en production, ou archétype méta comme « Dexter / Saburo / Smasher »).
---

Deck demandé : $ARGUMENTS

Tout se fait sans me redemander : seul un nom de deck ambigu (plusieurs decks trouvés) justifie une question, avec la liste des candidats.

## 1. Simulation (≈ 1 h sur 20 cœurs)

Depuis le dossier principal du projet (rien n'est modifié dans le dépôt, aucun worktree nécessaire), en arrière-plan :

```
npx tsx scripts/simulate-matchs.ts guide --deck "<nom>" --out <scratchpad>/guide-<slug>
```

- Le deck est cherché par nom dans les decks des joueurs en **production, en lecture seule** (nom exact, sinon un seul nom qui contient la recherche), puis parmi les archétypes méta de la base locale. « Deck introuvable : plusieurs decks correspondent… » : me demander lequel (la liste donne l'identifiant et la date de chaque deck ; deux joueurs peuvent avoir un deck du même nom), relancer avec `--deck <id>`.
- Adversaires : les archétypes méta de la base locale (un représentant par trio de Legends). Méta ancien → `npx tsx scripts/import-meta-decks.ts` d'abord si je l'ai demandé.
- `--collection <e-mail ou id du joueur>` : « seulement avec mes cartes » — optimisation et side limités aux cartes de sa collection en production (lecture seule), au plus les exemplaires possédés. Le compte de l'utilisateur est l'admin propriétaire des decks « Adam Smasher / … ».
- `--echelle 0.05` : essai rapide (≈ 3 min) pour vérifier que tout tourne ; jamais pour le guide publié.
- Étapes affichées : 1 étude de la liste (matchups, classement toutes rondes, cartes, combos, Go Solo, optimisation), 2 versions du deck (échanges de l'optimisation cumulés, 400 parties par adversaire), 3 étude de jeu de la version recommandée (600 parties par adversaire), 4 mains de départ, 5 side deck.

Sortie dans le dossier `--out` :
- `donnees/*.json` : un fichier par jeu de données du tableau de bord, mêmes noms et colonnes que le modèle (les ids `g_*` désignent la version recommandée).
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

Trois phrases : ce que montre le guide (victoires de la liste et de la recommandée, principaux changements), ce qui est supposé (IA identique des deux côtés, méta de la base locale, écart < 2 points = marge d'erreur), et que tous ceux qui ouvrent le tableau de bord lisent ses fichiers joints. Puis le lien. Les numéros de version des fichiers et le détail des étapes, seulement si je les demande.

## Limites à rappeler dans l'onglet Méthode

- L'IA ne planifie pas sur plusieurs tours : les écarts entre decks sont plus fiables que les pourcentages absolus.
- Cartes non codées (`UNSUPPORTED` de `scripts/simulateur/cards.ts`), inactives ou « not-legal » : jamais proposées par l'optimisation ni le side ; si le deck en contient, le signaler.
- IA : l'IA en place complète (poids, blocages, mulligan, dé de Gig) de `scripts/simulateur/poids-appris.json`, la même des deux côtés ; l'onglet Apprentissage montre son entraînement et son taux contre l'IA précédente.
- Un trio de Legends du méta n'est représenté que par sa liste la plus jouée.
