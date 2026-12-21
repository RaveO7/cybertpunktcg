## ADDED Requirements

### Requirement: Bloc Usage
La page des statistiques SHALL afficher un bloc Usage qui donne, pour la période : les termes les plus recherchés et les termes recherchés sans résultat (10 premiers chacun, avec leur nombre), les filtres les plus utilisés, les fiches de cartes les plus consultées (d'après les pages vues), les cartes les plus ajoutées à la collection et aux souhaits (nom de la carte), et le nombre d'imports de collection et de deck. Les filtres d'audience de la page (pays, appareil…) MUST NOT s'appliquer à ce bloc.

#### Scenario: Recherche sans résultat
- **WHEN** « jonny » a été recherché 12 fois sans résultat pendant la période
- **THEN** le bloc affiche « jonny » avec 12 dans les recherches sans résultat

#### Scenario: Carte ajoutée
- **WHEN** une impression de « Johnny Silverhand » a été ajoutée 5 fois à des collections
- **THEN** le bloc affiche « Johnny Silverhand » avec 5 dans les cartes ajoutées

### Requirement: Bloc Parcours
La page SHALL afficher un bloc Parcours, calculé à partir des comptes (administrateurs exclus) créés pendant la période : nombre d'inscrits, combien ont au moins une carte en collection, combien ont au moins un deck, et la part revenue au moins 7 jours puis au moins 30 jours après leur inscription. La part revenue après N jours SHALL ne compter que les comptes créés depuis au moins N jours, et la dernière activité connue d'un compte est la dernière ouverture de sa session.

#### Scenario: Compte trop récent
- **WHEN** un compte a été créé il y a 3 jours
- **THEN** il compte dans les inscrits mais pas dans le calcul du retour à 7 jours

### Requirement: Page Carte des clics
Une page d'administration « Carte des clics », reliée depuis la page des statistiques, SHALL afficher une page du site choisie dans la liste des pages les plus cliquées de la période, dans un cadre à la largeur du type d'appareil choisi (mobile 390 px, ordinateur 1280 px), avec les clics superposés en carte de chaleur, et les clics répétés et non cliquables distingués. Elle SHALL afficher le nombre de clics, de clics répétés et de clics non cliquables de la page, Une page dont le chemin garde un paramètre masqué (`/classeur/[token]`) SHALL afficher ses nombres sans cadre, faute d'adresse réelle à ouvrir. Elle SHALL être réservée aux administrateurs, comme la page des statistiques.

#### Scenario: Choix d'une page
- **WHEN** l'administrateur choisit `/cartes` et « mobile »
- **THEN** la page du catalogue s'affiche à 390 px de large avec les clics mobiles de la période superposés

#### Scenario: Non-administrateur
- **WHEN** un membre non administrateur ouvre la carte des clics
- **THEN** l'accès est refusé comme pour la page des statistiques
