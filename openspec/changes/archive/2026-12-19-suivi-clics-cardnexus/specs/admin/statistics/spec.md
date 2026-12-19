## ADDED Requirements

### Requirement: Bloc Clics CardNexus
Le bloc Clics CardNexus SHALL afficher, à partir des clics sortants enregistrés sur la période : le nombre de clics et de visiteurs uniques, chacun comparé à la période précédente, une courbe par jour (jours sans clic à zéro) dont le détail d'un jour s'affiche au survol, au toucher ou au clavier, le classement des emplacements (fiche carte, ligne d'impression, deck, liste de souhaits) et les 10 cartes les plus cliquées, désignées par leur nom. Les filtres du bloc Audience MUST NOT s'appliquer à ce bloc. Sans aucun clic sur la période, le bloc SHALL l'indiquer.

#### Scenario: Clics de la période
- **WHEN** 3 clics ont été enregistrés sur la fiche de Johnny Silverhand et 1 sur un deck pendant les 7 derniers jours
- **THEN** le bloc affiche 4 clics, l'emplacement « fiche carte » en tête avec 3, et Johnny Silverhand en tête des cartes avec 3

#### Scenario: Filtre d'audience posé
- **WHEN** l'administrateur filtre l'audience sur la France
- **THEN** le bloc Clics CardNexus continue de compter tous les clics de la période

#### Scenario: Aucun clic
- **WHEN** aucun clic n'a été enregistré pendant la période
- **THEN** le bloc indique qu'il n'y a aucun clic sur la période
