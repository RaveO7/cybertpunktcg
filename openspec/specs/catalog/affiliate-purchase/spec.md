# catalog/affiliate-purchase Specification

## Purpose
Construire les liens d'achat vers CardNexus (une carte, ou une liste de cartes en panier) avec l'identifiant partenaire du site quand il est configuré, et un repli utile tant qu'il ne l'est pas.

## Requirements

### Requirement: Produit Cardmarket d'une impression
L'import quotidien des prix Cardmarket MUST enregistrer, pour chaque impression qu'il cote, l'id du produit Cardmarket auquel il l'a reliée, et MUST remplacer cette valeur quand l'import relie l'impression à un autre produit. Une impression qui n'est plus cotée MUST perdre son id, comme son prix.

#### Scenario: Impression cotée
- **WHEN** l'import relie l'impression « Johnny Silverhand » au produit Cardmarket 812345
- **THEN** l'impression porte l'id Cardmarket 812345 après l'import

#### Scenario: Impression qui n'est plus reliée
- **WHEN** un import ne relie plus une impression à aucun produit
- **THEN** l'impression ne porte plus d'id Cardmarket

### Requirement: Lien d'achat d'une impression
Le lien d'achat CardNexus d'une impression MUST être `https://af.cardnexus.link/{mpId}/cm/{idCardmarket}` quand l'identifiant partenaire et l'id Cardmarket sont connus. Sans id Cardmarket, il MUST être la recherche affiliée par nom anglais `https://af.cardnexus.link/{mpId}/{nom}`. Sans identifiant partenaire, il MUST être la recherche CardNexus de la section Cyberpunk par nom anglais, dans la langue de la page si CardNexus la propose (fr, en), en anglais sinon.

#### Scenario: Identifiant partenaire et id Cardmarket connus
- **WHEN** l'identifiant partenaire vaut 1111 et l'impression porte l'id Cardmarket 812345
- **THEN** le lien est `https://af.cardnexus.link/1111/cm/812345`

#### Scenario: Impression sans id Cardmarket
- **WHEN** l'identifiant partenaire vaut 1111 et l'impression n'a pas d'id Cardmarket
- **THEN** le lien est la recherche affiliée `https://af.cardnexus.link/1111/Johnny%20Silverhand`

#### Scenario: Identifiant partenaire absent
- **WHEN** l'identifiant partenaire n'est pas configuré et la page est en allemand
- **THEN** le lien est `https://cardnexus.com/en/search?game=cyberpunk&q=…` avec le nom anglais de la carte

### Requirement: Lien panier d'une liste de cartes
Avec l'identifiant partenaire, le lien panier d'une liste MUST être `https://af.cardnexus.link/{mpId}/products/cm/{lignes}` : une ligne `{idCardmarket}.{quantité}` par produit, lignes séparées par `~`, toutes langues et toutes finitions. Deux cartes qui partagent un id MUST être regroupées en une ligne, quantités additionnées. Les cartes sans id Cardmarket MUST être exclues et comptées. Au-delà de 400 lignes, les suivantes MUST être exclues et comptées.

#### Scenario: Liste de manquantes
- **WHEN** il manque 3 exemplaires du produit 812345 et 1 du produit 799001, identifiant partenaire 1111
- **THEN** le lien est `https://af.cardnexus.link/1111/products/cm/812345.3~799001.1`

#### Scenario: Carte sans id Cardmarket
- **WHEN** une des cartes manquantes n'a pas d'id Cardmarket
- **THEN** elle n'apparaît pas dans le lien et elle est comptée parmi les cartes à chercher à la main

### Requirement: Marquage des liens d'affiliation
Un lien qui porte l'identifiant partenaire MUST être marqué `rel="sponsored"` et s'ouvrir dans un nouvel onglet. Un lien de repli sans identifiant MUST s'ouvrir dans un nouvel onglet, sans le marquage sponsorisé.

#### Scenario: Lien affilié
- **WHEN** l'identifiant partenaire est configuré
- **THEN** le lien d'achat porte `rel="sponsored noopener noreferrer"` et `target="_blank"`
