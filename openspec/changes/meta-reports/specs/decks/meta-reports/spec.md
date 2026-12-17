# Spec Delta

## Purpose

Publier automatiquement une page publique et indexable pour chaque rapport méta importé (top hebdomadaire, tournoi, saison), avec son évolution et un fil RSS, pour donner au site un contenu d'actualité renouvelé sans rédaction manuelle.

## ADDED Requirements

### Requirement: Page d'un rapport méta
Chaque rapport importé de type hebdomadaire, tournoi ou saison MUST avoir une page publique `/decks/meta/rapports/<slug>` (slug du rapport source), dans chacune des 5 langues. Le classement LJD, relevé en continu, MUST NOT avoir de page. Un slug inconnu ou un rapport LJD MUST renvoyer une page 404.

#### Scenario: Nouveau top hebdomadaire importé
- **WHEN** le robot importe le rapport `weekly-meta-2026-w49`
- **THEN** la page `/fr/decks/meta/rapports/weekly-meta-2026-w49` existe sans autre action, et la même page est servie sous `/en`, `/de`, `/es` et `/it`

#### Scenario: Rapport LJD
- **WHEN** un visiteur demande `/fr/decks/meta/rapports/ljd-meta-classee`
- **THEN** il reçoit une page 404

### Requirement: Contenu d'un rapport
La page MUST afficher le titre du rapport (« Méta de la semaine 49 — 2026 » pour un hebdomadaire, le nom de l'événement sinon), sa date, le nombre de decks et le classement : place, Legends du deck et lien vers la page du deck. Les statistiques publiées avec un classement MUST être affichées. Tout le contenu MUST être calculé à partir des données importées : aucun texte rédigé à la main, aucun pseudo de joueur.

#### Scenario: Lecture du classement
- **WHEN** un visiteur ouvre la page d'un top 10 hebdomadaire
- **THEN** il voit les 10 places dans l'ordre, chacune avec les Legends du deck et un lien vers `/decks/meta/<id>`, et aucun nom de joueur

### Requirement: Synthèse des archétypes et des cartes
La page MUST résumer le rapport : archétypes représentés (trio de Legends, nombre de decks, meilleure place), puis les cartes hors Legends présentes dans le plus de decks du classement (nombre de decks qui la jouent et nombre moyen d'exemplaires), avec un lien vers la fiche publique de chaque carte. Les cartes du sideboard et les cartes inconnues du catalogue MUST NOT être comptées.

#### Scenario: Archétype joué deux fois
- **WHEN** deux decks du classement ont les mêmes trois Legends, à la 2e et à la 5e place
- **THEN** l'archétype apparaît une fois, « 2 decks · meilleure place : 2e »

#### Scenario: Carte la plus jouée
- **WHEN** une carte figure dans 8 des 10 decks, à 3 exemplaires dans 6 d'entre eux et 2 dans les 2 autres
- **THEN** elle est listée « 8 decks · 2,8 exemplaires en moyenne » avec un lien vers sa fiche

### Requirement: Évolution depuis le rapport précédent
La page MUST comparer le rapport au rapport précédent du même type (date antérieure la plus proche) par archétype : nouveaux archétypes, archétypes disparus, et meilleure place en hausse ou en baisse. Sans rapport précédent du même type, la section MUST être omise.

#### Scenario: Nouvel archétype
- **WHEN** un trio absent de la semaine 48 entre dans le top de la semaine 49
- **THEN** la page de la semaine 49 le signale comme nouveau

#### Scenario: Archétype disparu
- **WHEN** un trio du top de la semaine 48 n'est plus dans celui de la semaine 49
- **THEN** la page de la semaine 49 le liste parmi les archétypes sortis

#### Scenario: Premier rapport d'un type
- **WHEN** un visiteur ouvre le seul rapport de saison importé
- **THEN** aucune section d'évolution n'est affichée

### Requirement: Navigation entre rapports et lien vers la source
La page MUST proposer des liens vers le rapport précédent et le suivant du même type (s'ils existent), vers l'index des rapports, et un lien vers la page source du rapport.

#### Scenario: Dernier rapport hebdomadaire
- **WHEN** un visiteur ouvre le rapport hebdomadaire le plus récent
- **THEN** il voit un lien vers la semaine précédente, aucun lien « suivant », et un lien vers la page source

### Requirement: Index des rapports
La page publique `/decks/meta/rapports` MUST lister tous les rapports ayant une page, du plus récent au plus ancien, chacun avec son type, sa date, son titre et les Legends du deck classé 1er. L'onglet Méta MUST contenir un lien vers cet index.

#### Scenario: Consultation de l'index
- **WHEN** un visiteur ouvre `/decks/meta/rapports`
- **THEN** il voit la semaine 48, puis le tournoi du 23 novembre, puis la semaine 47, chacun menant à sa page

#### Scenario: Accès depuis l'onglet Méta
- **WHEN** un visiteur est sur `/decks/meta`
- **THEN** un lien « Rapports du méta » mène à `/decks/meta/rapports`

### Requirement: Référencement des rapports
L'index et chaque page de rapport MUST être indexables, avec un titre et une description propres à la page dans la langue de la page, une URL canonique et les alternatives hreflang des 5 langues (x-default : anglais).

#### Scenario: Balises d'une page de rapport
- **WHEN** un robot lit `/en/decks/meta/rapports/weekly-meta-2026-w48`
- **THEN** la page n'a pas de directive noindex, sa canonique est elle-même, et elle déclare ses 5 versions linguistiques et x-default

### Requirement: Fil RSS des rapports
Le site MUST servir, pour chaque langue, un fil RSS 2.0 des 20 rapports les plus récents ayant une page : titre, lien absolu vers la page dans cette langue, date du rapport et résumé (vainqueur et nombre de decks). Les pages de rapport et l'index MUST déclarer ce fil dans leur en-tête.

#### Scenario: Abonnement d'un bot Discord
- **WHEN** un lecteur RSS interroge le fil français après l'import de la semaine 49
- **THEN** le premier élément est « Méta de la semaine 49 — 2026 », avec le lien absolu vers sa page française
