# catalog/character-pages Specification

## Purpose
Répondre aux recherches de noms de personnages de Cyberpunk TCG avec une page publique par personnage qui regroupe toutes ses cartes et relie leurs fiches.

## Requirements

### Requirement: Personnages d'une carte
Le site MUST déduire les personnages d'une carte de son nom anglais lorsqu'il a la forme « Personnage: sous-titre », pour les seules cartes de type Légende ou Unité. Plusieurs personnages séparés par « & » MUST être tous retenus. Les variantes d'un même nom (l'un est le prénom de l'autre, comme « Jackie » et « Jackie Welles ») MUST être fusionnées sous le nom le plus complet, et l'adresse de la page MUST être dérivée de ce nom.

#### Scenario: Carte à deux personnages
- **WHEN** le catalogue contient « Jackie & V: Chooms to the End », « Jackie Welles: Mama's Favorite » et « V: Streetkid »
- **THEN** la page « Jackie Welles » (`jackie-welles`) et la page « V » (`v`) contiennent toutes deux « Jackie & V: Chooms to the End »

#### Scenario: Équipement au nom de la forme « Nom: sous-titre »
- **WHEN** le catalogue contient l'Équipement « Satori: Sword of Saburo »
- **THEN** aucune page personnage « Satori » n'existe

#### Scenario: Nom sans deux-points
- **WHEN** une carte s'appelle « Afterlife Bouncer »
- **THEN** elle n'apparaît sur aucune page personnage

### Requirement: Page publique d'un personnage
Chaque personnage ayant au moins une carte MUST avoir une page publique, rendue côté serveur et consultable sans compte, à une adresse localisée (fr `/cartes/personnage/<slug>`, en `/en/cards/character/<slug>`, de `/de/karten/charakter/<slug>`, es `/es/cartas/personaje/<slug>`, it `/it/carte/personaggio/<slug>`). Elle MUST afficher un titre principal « <Nom> — toutes ses cartes Cyberpunk TCG » (traduit), une introduction tirée uniquement des données du catalogue (nombre de cartes, types, couleurs, plage de coût, extensions, plage de prix Cardmarket seulement si des prix existent), toutes ses cartes dans l'ordre du catalogue avec un lien vers chaque fiche, et des liens vers les autres pages personnage. Une adresse ne correspondant à aucun personnage MUST répondre 404.

#### Scenario: Page d'un personnage
- **WHEN** un visiteur ouvre `/en/cards/character/goro-takemura`
- **THEN** il voit le titre « Goro Takemura — all Cyberpunk TCG cards » et les trois cartes Goro Takemura, chacune liée à sa fiche

#### Scenario: Personnage d'une seule carte
- **WHEN** un visiteur ouvre `/cartes/personnage/rebecca`
- **THEN** il voit la page de Rebecca avec sa carte « Rebecca: Having a Moment »

#### Scenario: Aucun prix connu
- **WHEN** aucune carte du personnage n'a de prix Cardmarket
- **THEN** l'introduction ne mentionne aucun prix

#### Scenario: Personnage inconnu
- **WHEN** un visiteur ouvre `/cartes/personnage/inconnu`
- **THEN** la réponse est une page 404

### Requirement: Indexation d'une page personnage par langue
Une page personnage MUST être indexable dans une langue seulement si toutes ses cartes y ont leur texte traduit (même règle que les fiches). Ses balises hreflang et le sitemap MUST ne déclarer que les langues indexables, avec `x-default` vers la version anglaise ; une version non indexable MUST porter `noindex`. Chaque version MUST avoir une URL canonique absolue vers elle-même.

#### Scenario: Toutes les cartes traduites
- **WHEN** toutes les cartes de Hanako Arasaka ont leur texte en allemand
- **THEN** le sitemap contient `/de/karten/charakter/hanako-arasaka` et le hreflang `de` de la page y pointe

#### Scenario: Une carte non traduite
- **WHEN** une carte d'un personnage n'a pas de texte en italien
- **THEN** la version italienne de sa page porte `noindex` et n'apparaît ni dans le sitemap ni dans les hreflang

### Requirement: Données structurées d'une page personnage
Une page personnage MUST publier un fil d'Ariane (BreadcrumbList : liste des cartes, puis la page) et une liste (ItemList) de ses cartes avec l'URL de leur fiche dans la langue de la page.

#### Scenario: JSON-LD
- **WHEN** un robot lit `/fr/cartes/personnage/hanako-arasaka`
- **THEN** il trouve un BreadcrumbList et un ItemList listant les fiches des cartes de Hanako Arasaka

### Requirement: Liens vers les pages personnage
Chaque fiche d'une carte rattachée à un personnage MUST proposer un lien « Toutes les cartes de <personnage> » vers chacune de ses pages personnage, même si le personnage n'a pas d'autre carte. La liste publique des cartes MUST lister les pages personnage dans sa section « Parcourir les cartes ».

#### Scenario: Fiche d'une carte à deux personnages
- **WHEN** un visiteur ouvre la fiche « Jackie & V: Chooms to the End »
- **THEN** il voit un lien vers la page de Jackie Welles et un lien vers la page de V

#### Scenario: Liste des cartes
- **WHEN** un visiteur ouvre `/cartes`
- **THEN** la section « Parcourir les cartes » contient un groupe « Par personnage » avec un lien vers chaque page personnage
