# admin/statistics Specification

## Purpose
Donner à l'administrateur une vue d'ensemble du site (audience, comptes, activité, tournois et boutiques, santé technique) sur une page réservée de `/admin`.

## Requirements

### Requirement: Accès réservé aux administrateurs
La page `/admin/statistiques` et les données qui l'alimentent SHALL être réservées aux comptes administrateurs, vérifiés côté serveur. La page MUST NOT être indexée. La page `/admin` SHALL contenir un lien vers elle.

#### Scenario: Compte ordinaire
- **WHEN** un compte non administrateur demande les statistiques
- **THEN** il reçoit un refus (403) et la page affiche un message d'accès refusé

#### Scenario: Visiteur non connecté
- **WHEN** un visiteur sans session demande les statistiques
- **THEN** il reçoit un refus (401) sans aucune donnée

### Requirement: Période et comparaison
La page SHALL proposer une période de 7, 30 ou 90 jours (30 par défaut), se terminant maintenant. Chaque chiffre de période SHALL être accompagné de sa variation par rapport à la période précédente de même durée. Toute autre durée demandée SHALL être refusée (400).

#### Scenario: Changement de période
- **WHEN** l'administrateur choisit 7 jours
- **THEN** tous les blocs se recalculent sur les 7 derniers jours, comparés aux 7 jours d'avant

#### Scenario: Période inconnue
- **WHEN** les statistiques sont demandées pour 45 jours
- **THEN** la demande est refusée avec le statut 400

### Requirement: Bloc Audience
Le bloc Audience SHALL afficher, à partir du suivi maison : pages vues et visiteurs uniques de la période, une courbe par jour (jours sans visite à zéro) dont le détail d'un jour (visiteurs et pages vues) s'affiche au survol, au toucher ou au clavier, les pages les plus vues, les sources, les types d'appareil, les pays et les langues, chaque classement limité aux 10 premiers. Un clic sur une ligne d'un classement SHALL filtrer tout le bloc sur cette valeur exacte (page, source, pays, langue, appareil) ; les filtres se cumulent, sont gardés dans l'adresse de la page et se retirent un par un ou tous ensemble. Les visites d'un compte administrateur MUST NOT être enregistrées.

#### Scenario: Filtre par pays
- **WHEN** l'administrateur clique sur « France » dans le classement des pays
- **THEN** tous les chiffres, la courbe et les classements du bloc ne comptent que les pages vues depuis la France, et l'adresse contient le filtre

#### Scenario: Détail d'un jour
- **WHEN** l'administrateur survole ou touche la courbe
- **THEN** une bulle montre la date, les visiteurs et les pages vues de ce jour

#### Scenario: Visite de l'administrateur
- **WHEN** un compte administrateur ouvre une page du site
- **THEN** aucune page vue n'est enregistrée

#### Scenario: Jours sans visite
- **WHEN** aucune page vue n'a été enregistrée un jour de la période
- **THEN** la courbe montre ce jour à zéro

#### Scenario: Visiteur sur plusieurs jours
- **WHEN** un même visiteur vient deux jours différents de la période
- **THEN** il compte pour deux visiteurs (une empreinte par jour)

### Requirement: Bloc Vercel Analytics
Le bloc Vercel Analytics SHALL afficher les pages vues, les visiteurs et les pages les plus vues lus auprès de Vercel, sur la période choisie limitée à 30 jours (avec mention de cette limite pour 90 jours). Sans jeton configuré, le bloc SHALL indiquer « non configuré » ; si Vercel ne répond pas, le bloc SHALL afficher une erreur sans empêcher les autres blocs de s'afficher. Le jeton MUST NOT être transmis au navigateur.

#### Scenario: Jeton absent
- **WHEN** la variable du jeton n'est pas définie
- **THEN** le bloc indique « non configuré » et les autres blocs s'affichent normalement

#### Scenario: Vercel en panne
- **WHEN** l'API de Vercel répond par une erreur
- **THEN** le bloc affiche une erreur et l'erreur est signalée dans les journaux

### Requirement: Bloc Comptes
Le bloc Comptes SHALL afficher, comptes administrateurs exclus : le nombre total de comptes, les nouveaux comptes et les connexions de la période (sessions ouvertes pendant la période ; une session fermée par une déconnexion n'est plus comptée), avec leur courbe par jour, les comptes actifs de la période (session ouverte ou prolongée pendant la période), les comptes publics, et la répartition par mode de connexion (mot de passe, Google, Apple ; un compte peut en avoir plusieurs).

#### Scenario: Compte administrateur
- **WHEN** un compte administrateur se connecte
- **THEN** ni le compte ni sa connexion ne sont comptés

#### Scenario: Compte actif
- **WHEN** un compte a ouvert l'application il y a 3 jours
- **THEN** il compte parmi les comptes actifs sur 7 jours

### Requirement: Bloc Activité
Le bloc Activité SHALL afficher, pour la période : les lignes de collection ajoutées ou modifiées, les decks créés, les souhaits ajoutés, les ventes enregistrées, les alertes de vente créées, les partages créés (classeur et decks) et les abonnements aux notifications.

#### Scenario: Deck créé
- **WHEN** un deck a été créé pendant la période
- **THEN** il est compté dans les decks créés

### Requirement: Bloc Tournois et boutiques
Le bloc Tournois et boutiques SHALL afficher : les tournois créés pendant la période, les tournois par statut, les joueurs inscrits pendant la période, les boutiques par statut de vérification (en attente mise en avant) et les tournois officiels importés à venir.

#### Scenario: Boutique en attente
- **WHEN** une boutique attend sa vérification
- **THEN** le bloc l'affiche avec un lien vers la page de vérification des boutiques

### Requirement: Bloc Santé technique
Le bloc Santé technique SHALL afficher : le nombre d'erreurs JavaScript des visiteurs sur la période et les messages les plus fréquents (5 premiers), ainsi que, pour chaque tâche planifiée, son dernier passage, son dernier succès et ses échecs consécutifs (signalés quand ils sont supérieurs à zéro). Le bloc SHALL contenir un lien vers Speed Insights sur le tableau de bord Vercel.

#### Scenario: Tâche en échec
- **WHEN** l'import des prix a échoué deux fois de suite
- **THEN** la tâche est signalée en échec avec le nombre d'échecs consécutifs

### Requirement: Affichage mobile et desktop
La page SHALL être lisible sur mobile (blocs empilés, aucun défilement horizontal de la page) et sur ordinateur (blocs en grille), dans les 5 langues de l'interface.

#### Scenario: Mobile
- **WHEN** la page est ouverte sur un écran de téléphone
- **THEN** les blocs sont empilés et la page ne défile pas horizontalement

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
