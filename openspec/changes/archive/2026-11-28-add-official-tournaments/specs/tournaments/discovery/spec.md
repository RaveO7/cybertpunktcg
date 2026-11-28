# Spec Delta

## ADDED Requirements

### Requirement: Tournois officiels dans l'annuaire
L'annuaire MUST lister, avec les tournois publics du site, les tournois officiels importés qui sont à venir ou en cours depuis moins de 12 heures. Ils MUST être triés avec les autres (par date, ou par distance). Chaque tournoi officiel MUST montrer le badge « Officiel », son nom, sa date, sa boutique, son adresse, sa distance si un point de recherche est connu, son prix, son format de jeu et sa limite de joueurs si elle est connue.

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

## MODIFIED Requirements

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
