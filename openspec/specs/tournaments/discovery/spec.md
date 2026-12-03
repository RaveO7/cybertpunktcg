# tournaments/discovery Specification

## Purpose
Aider un joueur à trouver les tournois publics qui l'intéressent, près de chez lui et aux dates qui lui conviennent, sous forme de liste ou de carte.

## Requirements

### Requirement: Annuaire des tournois publics
Une page publique, consultable sans compte, MUST lister les tournois publics à venir ou en cours, c'est-à-dire non terminés, non annulés et dont l'heure de début n'est pas passée depuis plus de 4 heures. L'heure de début est un instant absolu (saisie dans le fuseau du lieu) : un tournoi disparaît au même moment pour tous les visiteurs, quel que soit leur fuseau. Les tournois privés MUST NOT y apparaître. Chaque entrée MUST montrer nom, date, ville, distance (si un point de recherche est connu), prix, places restantes, format et boutique.

#### Scenario: Tournoi privé
- **WHEN** un visiteur consulte l'annuaire
- **THEN** aucun tournoi privé n'y figure

#### Scenario: Tournoi passé
- **WHEN** un tournoi public a commencé il y a plus de 4 heures, même s'il n'a pas été clôturé
- **THEN** il n'apparaît plus dans l'annuaire

### Requirement: Filtres de lieu
L'annuaire MUST permettre de filtrer par pays, puis par région et par ville parmi celles qui ont des tournois publics à venir. Chaque liste de choix MUST être limitée au niveau supérieur choisi.

#### Scenario: Filtre par ville
- **WHEN** un joueur choisit France puis Lyon
- **THEN** seuls les tournois dont le lieu est à Lyon sont listés

#### Scenario: Choix de région limités
- **WHEN** un joueur choisit Belgique
- **THEN** la liste des régions ne propose que des régions belges ayant des tournois

### Requirement: Recherche par rayon
L'annuaire MUST permettre de chercher autour d'un point, donné par la géolocalisation du navigateur (avec l'accord de l'utilisateur) ou par une ville saisie, dans un rayon de 5, 10, 25, 50, 100 ou 200 km. La distance MUST être calculée à vol d'oiseau. La position de l'utilisateur MUST NOT être enregistrée côté serveur.

#### Scenario: Autour de moi
- **WHEN** un joueur autorise la géolocalisation et choisit 25 km
- **THEN** seuls les tournois situés à 25 km ou moins sont listés, avec leur distance

#### Scenario: Géolocalisation refusée
- **WHEN** le navigateur refuse la géolocalisation
- **THEN** l'annuaire propose de saisir une ville et reste utilisable

### Requirement: Autres filtres
L'annuaire MUST permettre de filtrer par période (aujourd'hui, ce week-end, 7 jours, 30 jours, dates libres), format (boutique / compétitif), type de match (Bo1 / Bo3), prix (gratuit / payant), places restantes uniquement, inscriptions ouvertes uniquement, et boutique. Les filtres MUST se combiner et MUST être reflétés dans l'URL pour pouvoir être partagés.

#### Scenario: Filtres combinés
- **WHEN** un joueur filtre « ce week-end », « gratuit » et « Bo3 »
- **THEN** seuls les tournois remplissant les trois conditions sont listés

#### Scenario: Lien partagé
- **WHEN** un joueur ouvre un lien d'annuaire contenant des filtres
- **THEN** l'annuaire s'affiche avec ces filtres appliqués

### Requirement: Tri et mise en avant
L'annuaire MUST être trié par date de début croissante, ou par distance croissante quand un point de recherche est connu et que l'utilisateur le choisit. À critère égal, un tournoi de boutique vérifiée MUST passer avant les autres, et MUST porter le badge de vérification.

#### Scenario: Même heure
- **WHEN** deux tournois commencent à la même heure, dont un dans une boutique vérifiée
- **THEN** celui de la boutique vérifiée est listé en premier, avec son badge

### Requirement: Vue carte
L'annuaire MUST proposer une vue carte affichant les tournois filtrés à leur emplacement, regroupés par lieu quand plusieurs tournois partagent la même adresse ; un clic MUST ouvrir un résumé avec un lien vers la fiche (ou vers Melee pour un tournoi officiel). La carte MUST mentionner la source des données cartographiques. Les repères proches MUST être regroupés en grappes quand on dézoome, et la carte MUST montrer tous les lieux correspondant aux filtres. Le résumé d'un lieu MUST lister ses 3 prochains tournois et indiquer combien d'autres il propose.

#### Scenario: Plusieurs tournois dans la même boutique
- **WHEN** une boutique publie 3 tournois à venir
- **THEN** la carte montre un seul repère à son adresse, qui liste les 3 tournois

#### Scenario: Vue du monde
- **WHEN** un joueur ouvre la carte sans filtre
- **THEN** tous les lieux qui ont des tournois apparaissent, regroupés en grappes numérotées qui se séparent quand on zoome

### Requirement: Pagination et performance
La liste MUST afficher au plus 50 tournois, puis un bouton « Voir plus » qui ajoute les 50 suivants à la suite de la liste, tant qu'il en reste. Changer un filtre MUST repartir des 50 premiers. La vue carte MUST renvoyer au plus 5 000 lieux.

#### Scenario: Beaucoup de résultats
- **WHEN** 120 tournois correspondent aux filtres
- **THEN** la liste en montre 50 avec un bouton « Voir plus » ; deux clics affichent les 120

#### Scenario: Filtre changé après « Voir plus »
- **WHEN** un joueur a affiché 100 tournois puis change de période
- **THEN** la liste repart des 50 premiers résultats de la nouvelle recherche

### Requirement: Accès depuis la navigation
La page « Tournois » MUST proposer un accès à l'annuaire public, y compris pour un visiteur non connecté.

#### Scenario: Visiteur non connecté
- **WHEN** un visiteur non connecté ouvre l'app
- **THEN** il peut atteindre l'annuaire des tournois publics sans créer de compte

### Requirement: Tournois officiels dans l'annuaire
L'annuaire MUST lister, avec les tournois publics du site, les tournois officiels importés à venir ou commencés depuis moins de 4 heures (heure de la source, avec son fuseau). Ils MUST être triés avec les autres (par date, ou par distance). Chaque tournoi officiel MUST montrer le badge « Officiel », son nom, sa date, sa boutique, son adresse, sa distance si un point de recherche est connu, son prix, son format de jeu et sa limite de joueurs si elle est connue.

#### Scenario: Recherche autour d'une ville
- **WHEN** un joueur cherche à 25 km autour de Lyon
- **THEN** les tournois du site et les tournois officiels situés à 25 km ou moins sont listés ensemble, triés par distance

#### Scenario: Prix inconnu
- **WHEN** la source ne donne pas de prix pour un tournoi officiel
- **THEN** la carte indique « prix non communiqué », jamais « gratuit »

### Requirement: Inscription aux tournois officiels
Un clic sur un tournoi officiel, dans la liste comme sur la carte, MUST ouvrir sa page d'inscription Melee dans un nouvel onglet. Aucune fiche n'est créée sur le site pour ces tournois.

#### Scenario: Clic sur un tournoi officiel
- **WHEN** un joueur clique sur un tournoi officiel
- **THEN** la page Melee du tournoi s'ouvre dans un nouvel onglet

### Requirement: Filtre de source
L'annuaire MUST permettre de choisir la source des tournois : tous (par défaut), site seulement, ou officiels seulement. Ce choix MUST être reflété dans l'URL.

#### Scenario: Officiels seulement
- **WHEN** un joueur choisit « officiels »
- **THEN** seuls les tournois officiels sont listés

### Requirement: Filtres non vérifiables
Les tournois officiels MUST être masqués quand un filtre que leurs données ne permettent pas de vérifier est actif : format boutique/compétitif, type de match, région, ville choisie dans le menu, boutique, ou places restantes uniquement. Les filtres de pays, de point et de rayon, de période, de prix et d'inscriptions ouvertes MUST s'appliquer aussi à eux. Un tournoi officiel sans prix connu MUST être exclu des deux filtres de prix.

#### Scenario: Filtre Bo3
- **WHEN** un joueur filtre « Bo3 »
- **THEN** aucun tournoi officiel n'est listé

#### Scenario: Filtre gratuit
- **WHEN** un joueur filtre « gratuit »
- **THEN** seuls les tournois officiels dont le prix est connu et nul sont listés parmi les officiels

### Requirement: Source des tournois officiels
L'annuaire MUST indiquer que les tournois officiels proviennent du site officiel du jeu et de Melee, avec la date de leur dernière mise à jour.

#### Scenario: Mention visible
- **WHEN** un joueur consulte l'annuaire
- **THEN** il voit la provenance des tournois officiels et la date de leur dernière mise à jour
