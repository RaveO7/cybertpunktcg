# decks/meta Specification

## Purpose
Import quotidien des decks méta de cyberpunk-tcg-sim.online (tops hebdo, tournois, saisons), dédoublonnés et affichés dans l’onglet Méta, avec complétion selon la collection et copie dans ses decks. Aucun pseudo de joueur.

## Requirements

### Requirement: Import quotidien des decks méta
L'application MUST importer chaque jour, depuis cyberpunk-tcg-sim.online, les decks des rapports de top 10 hebdomadaire (`/meta/weekly-meta-AAAA-wNN`), de top 8 des tournois et de top 10 de saison classée (`/meta/<rapport>`) découvertes par le plan du site `/meta/sitemap.xml`. Les requêtes MUST porter l'identité de l'application (`CyberpunkTCG/1.0 (<url du site>)`), respecter les chemins interdits du robots.txt et être espacées d'au moins une seconde. Une page déjà importée n'est relue que si son événement date de moins de 14 jours. Un refus ou une réponse illisible du site MUST faire échouer l'import sans toucher aux données déjà importées et l'enregistrer dans le journal des tâches. Le même import MUST pouvoir être lancé à la main par un script.

#### Scenario: Nouvelle semaine publiée
- **WHEN** le plan du site liste une page `weekly-meta-2026-w49` jamais importée
- **THEN** ses 10 decks sont importés avec leur classement et la date de la semaine

#### Scenario: Site inaccessible
- **WHEN** le site répond 403 ou que la page ne contient aucun deck lisible
- **THEN** l'import est noté en échec dans le journal des tâches et les decks existants restent affichés

#### Scenario: Ancienne page déjà importée
- **WHEN** une page de tournoi de plus de 14 jours a déjà été importée
- **THEN** elle n'est pas relue

### Requirement: Méta classée des Joueurs du Dimanche
Le même import quotidien MUST aussi lire la « Méta classée » de lesjoueursdudimanche.fr (`/cardgame/cyberpunk`) : les trios dans l'ordre du classement, et pour chacun la liste de sa page `/cardgame/cyberpunk/decklist/meta-classee/<trio>` (Légendes et deck principal, puis le sideboard à part). Ce classement MUST être un seul rapport de type « ljd », mis à jour à chaque passage (date du relevé, places remplacées) plutôt qu'un nouveau rapport par relevé. Mêmes règles de politesse, de refus et de pseudos que l'autre source ; l'échec d'une des deux sources MUST NOT empêcher l'import de l'autre et MUST être noté dans le journal des tâches. Les « Decks de démarrage » du site ne sont pas repris : ce sont les starter decks déjà affichés par l'application. Chaque classement LJD MUST garder le tier, le pourcentage de victoires et le nombre de parties publiés pour le trio, affichés à la suite du classement (« Tier S · 58,1 % de victoires · 6 705 parties ») ; une statistique absente de la page est omise.

#### Scenario: Nouveau relevé LJD
- **WHEN** la page du jeu annonce un relevé du 17 novembre avec les mêmes trios
- **THEN** le rapport LJD prend la date du 17 novembre et chaque deck garde un seul classement LJD

#### Scenario: LJD indisponible
- **WHEN** lesjoueursdudimanche.fr refuse une page mais que cyberpunk-tcg-sim.online répond
- **THEN** les decks du simulateur sont importés, rien n'est écrit pour LJD et l'échec est noté

### Requirement: Dédoublonnage des decks
Deux decks dont les listes de cartes (cartes et quantités) sont identiques MUST être un seul deck méta, avec une apparition par classement obtenu (événement, place, date). Les cartes sont rapprochées du catalogue par leur nom ; une carte introuvable MUST être conservée par son nom d'origine et signalée « carte inconnue ».

#### Scenario: Même liste dans deux tops
- **WHEN** la même liste de 40 cartes finit 2e du top hebdo et 1re d'un tournoi
- **THEN** un seul deck méta existe, « joué 2 fois », avec ses deux classements

#### Scenario: Carte introuvable
- **WHEN** un nom de carte de la page ne correspond à aucune carte du catalogue
- **THEN** le deck est importé et la carte apparaît comme « carte inconnue » avec son nom d'origine

### Requirement: Pseudos masqués et lien vers la source
L'application MUST NOT lire, stocker ni afficher le pseudo des joueurs. Chaque deck méta MUST afficher son archétype (ses Legends), ses classements avec leur date, et pour chaque classement un lien vers la page source.

#### Scenario: Fiche d'un deck méta
- **WHEN** un visiteur consulte un deck méta
- **THEN** il voit les Legends, « 1er — Tournoi X — 28 nov. » avec un lien vers la page du tournoi, et aucun nom de joueur

### Requirement: Onglet Méta
La page Decks MUST proposer un onglet public « Méta » listant les decks méta, triés d'abord par date de leur dernier classement (le plus récent en premier) puis par nombre d'apparitions ; un tri « Le plus de tops » MUST inverser cette priorité, et un tri « Meilleure place moyenne » MUST ranger par moyenne croissante des places obtenues (à égalité, le plus de classements d'abord). Chaque deck MUST afficher sa place moyenne. Un visiteur non connecté voit les decks sans complétion.

#### Scenario: Visiteur
- **WHEN** un visiteur non connecté ouvre `/decks/meta`
- **THEN** il voit la liste des decks méta, sans barre de complétion ni bouton de copie

#### Scenario: Page d'un deck
- **WHEN** l'utilisateur (connecté ou non) clique sur le visuel d'un deck méta ou préconstruit, ou sur « Voir les cartes »
- **THEN** la page `/decks/meta/<id>` s'ouvre : en-tête (Legends en fond, classements, place moyenne, nombre de cartes, copie), puis toutes les cartes en grandes images regroupées par type (Legends, Unités, Programmes, Équipements), quantité en badge

#### Scenario: Fiche d'une carte du deck
- **WHEN** l'utilisateur clique sur une carte de la page d'un deck
- **THEN** la fiche carte habituelle (celle du catalogue et de la collection) s'ouvre sur cette carte, en lecture seule pour un visiteur ; ses flèches passent à la carte précédente / suivante du deck

#### Scenario: Tri « Le plus de tops »
- **WHEN** l'utilisateur choisit « Le plus de tops »
- **THEN** le deck joué 5 fois passe avant celui joué 2 fois, même si ce dernier est plus récent

#### Scenario: Filtre par couleurs
- **WHEN** l'utilisateur choisit la combinaison rouge, rouge, jaune parmi celles proposées (seules les combinaisons présentes sont listées, avec leur nombre de decks)
- **THEN** seuls les decks dont les trois Legends sont exactement deux rouges et une jaune restent affichés (decks préconstruits compris), dans le tri choisi, et le filtre est gardé dans l'adresse (`?colors=rry`)

#### Scenario: Filtre par Legend
- **WHEN** l'utilisateur choisit « Adam Smasher » dans la liste des Legends
- **THEN** seuls les decks contenant une version d'Adam Smasher restent affichés ; ce filtre se combine avec celui des couleurs, et « Effacer les filtres » les retire tous deux

#### Scenario: Tri « Meilleure place moyenne »
- **WHEN** l'utilisateur choisit « Meilleure place moyenne »
- **THEN** un deck classé 1er et 3e (moyenne 2) passe avant un deck classé 2e, 4e et 6e (moyenne 4)

### Requirement: Complétion des decks méta
Pour un utilisateur connecté, chaque deck méta MUST afficher une barre de complétion (exemplaires possédés / total, tous tirages confondus, comme `decks/completion`) et son visuel MUST être grisé en proportion de la part manquante (0 % manquant : en couleur ; 100 % manquant : entièrement gris). Une carte inconnue compte comme manquante.

#### Scenario: Deck possédé à 75 %
- **WHEN** l'utilisateur possède 30 des 40 exemplaires d'un deck méta
- **THEN** la barre indique 75 % et le visuel est grisé à 25 %

### Requirement: Copier un deck méta
Un utilisateur connecté MUST pouvoir copier un deck méta dans ses decks en une action ; la copie porte le nom de l'archétype et contient les cartes connues. Les cartes inconnues MUST être signalées comme non copiées.

#### Scenario: Copie
- **WHEN** l'utilisateur copie un deck méta
- **THEN** un nouveau deck apparaît dans « Mes decks » avec les mêmes cartes et ses manquantes calculées

### Requirement: Import à la demande par un administrateur
La page `/admin` MUST permettre à un administrateur de lancer tout de suite le même import que le cron quotidien, d'en voir le résultat et le dernier passage. Toute autre personne (visiteur, compte non administrateur) MUST recevoir un refus (403) sans qu'aucune requête ne parte vers le site source.

#### Scenario: Import lancé par un administrateur
- **WHEN** un administrateur clique sur « Importer maintenant »
- **THEN** l'import tourne, son résultat s'affiche et le dernier passage est noté dans le journal des tâches

#### Scenario: Compte non administrateur
- **WHEN** un compte non administrateur appelle l'import
- **THEN** la réponse est 403 et rien n'est lancé
