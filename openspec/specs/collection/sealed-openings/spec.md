# collection/sealed-openings Specification

## Purpose

Permettre au collectionneur de marquer un produit scellé de sa collection comme ouvert, de noter ce qu'il contenait et de suivre ses ouvertures (coût, valeur obtenue) ainsi que leur effet sur l'évolution de sa collection.

## Requirements

### Requirement: Produits ouvrables
Seul un produit scellé de type « Sealed » possédé par l'utilisateur (booster, display, starter deck, kit) MUST pouvoir être ouvert. Les lots de cartes (type « Lot ») et les cartes MUST ne proposer aucune action d'ouverture. Le serveur MUST refuser une ouverture sur un tirage qui n'est pas un produit « Sealed ».

#### Scenario: Action proposée sur un booster possédé
- **WHEN** l'utilisateur affiche la fiche d'un booster dont il possède une ligne
- **THEN** la ligne propose l'action « Ouvrir »

#### Scenario: Pas d'action sur un lot
- **WHEN** l'utilisateur affiche la fiche d'un lot « Common Set » qu'il possède
- **THEN** aucune action « Ouvrir » n'est proposée

#### Scenario: Refus côté serveur
- **WHEN** une requête d'ouverture vise une ligne de collection qui contient une carte
- **THEN** le serveur répond par une erreur de validation et rien n'est modifié

### Requirement: Ouverture d'un exemplaire
Ouvrir MUST retirer un exemplaire de la ligne choisie : la quantité baisse de 1, et la ligne disparaît si elle tombe à 0. L'ouverture MUST garder le produit, sa langue, son prix d'achat unitaire, sa devise, sa date d'achat et la date d'ouverture. Cette date vaut aujourd'hui par défaut, peut être modifiée, et MUST ne pas être dans le futur ni avant la date d'achat connue.

#### Scenario: Ouverture d'un booster sur deux
- **WHEN** l'utilisateur ouvre un booster d'une ligne de 2 exemplaires achetés 5 € pièce
- **THEN** la ligne passe à 1 exemplaire et l'ouverture enregistre un coût de 5 €

#### Scenario: Date future refusée
- **WHEN** l'utilisateur choisit une date d'ouverture postérieure à aujourd'hui
- **THEN** l'ouverture est refusée avec un message traduit

#### Scenario: Ouverture simultanée du dernier exemplaire
- **WHEN** deux ouvertures du dernier exemplaire d'une ligne arrivent en même temps
- **THEN** une seule réussit et l'autre reçoit une erreur indiquant que le produit n'est plus en collection

### Requirement: Contenu de l'ouverture
L'utilisateur MAY indiquer les cartes obtenues : tirages de cartes du catalogue (pas de produit scellé), avec leur quantité (au moins 1) et leur état. Une ouverture sans contenu MUST rester valide. Le contenu MUST pouvoir être complété ou corrigé après coup.

#### Scenario: Ouverture sans contenu
- **WHEN** l'utilisateur ouvre une display sans saisir de cartes
- **THEN** l'ouverture est enregistrée avec un contenu vide

#### Scenario: Contenu complété plus tard
- **WHEN** l'utilisateur ajoute 3 cartes au contenu d'une ouverture existante
- **THEN** le journal affiche ces 3 cartes pour cette ouverture

#### Scenario: Produit scellé refusé dans le contenu
- **WHEN** le contenu saisi contient un produit scellé
- **THEN** le serveur refuse la requête avec une erreur de validation

### Requirement: Ajout des cartes obtenues à la collection
Lors de l'enregistrement du contenu, une option cochée par défaut MUST ajouter les cartes saisies à la collection, sans prix d'achat et datées du jour d'ouverture, dans la même opération que l'ouverture. Décochée, les cartes MUST être notées dans l'ouverture sans toucher la collection.

#### Scenario: Cartes ajoutées en collection
- **WHEN** l'utilisateur ouvre un booster en saisissant 12 cartes, option cochée
- **THEN** les 12 cartes apparaissent dans sa collection, datées du jour d'ouverture

#### Scenario: Option décochée
- **WHEN** l'utilisateur saisit le contenu avec l'option décochée
- **THEN** sa collection de cartes est inchangée

### Requirement: Annulation d'une ouverture
L'utilisateur MUST pouvoir annuler une ouverture. Le produit revient alors dans sa collection avec son prix d'achat, sa devise, sa date d'achat et sa langue d'origine. Les cartes déjà ajoutées à la collection y restent, et un message le rappelle.

#### Scenario: Annulation
- **WHEN** l'utilisateur annule l'ouverture d'un booster acheté 5 €
- **THEN** un exemplaire du booster à 5 € revient dans sa collection et l'ouverture disparaît du journal

### Requirement: Journal des ouvertures
La page Investissement MUST afficher le journal des ouvertures de l'utilisateur, de la plus récente à la plus ancienne. Pour chacune : date, produit, coût, cartes obtenues et valeur actuelle de ces cartes au prix tendance importé. Une valeur ou un coût inconnu MUST s'afficher vide, jamais estimé. L'écart (valeur − coût) MUST n'être affiché que si les deux sont connus.

#### Scenario: Ouverture rentable
- **WHEN** un booster acheté 5 € a donné des cartes valant 8 € au prix tendance
- **THEN** le journal affiche coût 5 €, valeur 8 € et écart +3 €

#### Scenario: Coût inconnu
- **WHEN** le produit ouvert n'avait pas de prix d'achat
- **THEN** le journal affiche la valeur des cartes et aucun écart

#### Scenario: Aucune ouverture
- **WHEN** l'utilisateur n'a jamais ouvert de produit
- **THEN** la section du journal n'est pas affichée

### Requirement: Effet sur la courbe d'investissement
Un produit ouvert MUST compter dans la valeur de la courbe de sa date d'achat jusqu'à la veille de son ouverture, puis plus du tout. Son coût connu MUST rester dans le montant investi après l'ouverture. Les cartes obtenues ajoutées à la collection comptent à partir du jour d'ouverture. Annuler ou modifier une ouverture MUST mettre la courbe à jour.

#### Scenario: Courbe avant et après ouverture
- **WHEN** un booster acheté 5 € le 1er mars est ouvert le 10 mars
- **THEN** la courbe compte sa valeur du 1er au 9 mars, ne la compte plus à partir du 10 mars, et l'investi garde 5 € après le 10 mars

### Requirement: Repères d'ouverture sur la courbe
La courbe d'investissement MUST afficher un repère à chaque jour d'ouverture de la période affichée. Son info-bulle donne le produit, le coût et la valeur des cartes obtenues, avec les mêmes règles de valeur inconnue que le journal.

#### Scenario: Repère affiché
- **WHEN** l'utilisateur affiche la courbe sur une période qui contient une ouverture
- **THEN** un repère d'ouverture apparaît à ce jour, avec le nom du produit

### Requirement: Accès et confidentialité
Les ouvertures MUST être privées : chaque lecture, modification et annulation MUST porter uniquement sur les ouvertures et les lignes de collection de l'utilisateur connecté. La suppression du compte MUST supprimer ses ouvertures.

#### Scenario: Ouverture d'un autre compte
- **WHEN** un utilisateur tente d'annuler l'ouverture d'un autre compte
- **THEN** le serveur répond « introuvable » et rien n'est modifié

### Requirement: Ouverture en ligne uniquement
Ouvrir, modifier ou annuler une ouverture MUST demander une connexion. Hors ligne, l'action MUST être refusée avec un message qui indique qu'il faut être en ligne, sans rien mettre en file d'attente.

#### Scenario: Ouverture hors ligne
- **WHEN** l'utilisateur tente d'ouvrir un produit sans réseau
- **THEN** un message indique qu'il faut être en ligne et la collection est inchangée
