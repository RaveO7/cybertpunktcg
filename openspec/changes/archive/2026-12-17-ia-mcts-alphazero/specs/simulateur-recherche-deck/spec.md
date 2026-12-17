# Spec Delta

## MODIFIED Requirements

### Requirement: Recherche sur tous les trios
La recherche SHALL considérer tous les trios de Legends permis :
1. un criblage court de chaque trio ;
2. une évolution génétique des meilleurs trios, avec une taille de deck libre entre 40 et 50 cartes ;
3. une validation finale des meilleurs decks sur des matchs Bo3 neufs, joués par l'IA forte en place.

Le mode (rapide, normal ou long) MUST fixer le nombre de trios retenus et le volume de parties. Le nombre de trios et l'échelle restent réglables pour remplacer ceux du mode.

#### Scenario: Classement complet
- **WHEN** le criblage est terminé
- **THEN** chaque trio permis a un taux de victoire et un rang, et seuls les mieux classés passent à l'évolution

#### Scenario: Essai rapide
- **WHEN** la recherche est lancée en mode rapide
- **THEN** elle parcourt toutes les étapes en quelques minutes, avec des volumes réduits et l'IA rapide seule

### Requirement: Adversaires de la recherche
Les decks SHALL être évalués contre les archétypes méta de la base locale (un représentant par trio) et contre un panthéon des meilleurs decks trouvés pendant la recherche.

Chaque évaluation MUST se jouer en matchs Bo3 des deux côtés de la table :
- criblage et évolution : par l'IA rapide, sans side, avec pour note le taux de victoire par partie ;
- validation finale : par l'IA forte en place, avec le side du deck gagnant.

#### Scenario: Panthéon des decks
- **WHEN** une génération produit un deck meilleur que tous ceux du panthéon
- **THEN** il rejoint le panthéon et sert d'adversaire aux générations suivantes

#### Scenario: Validation avec side
- **WHEN** le side du meilleur deck est calculé
- **THEN** ses matchups publiés sont des matchs Bo3 où le side est appliqué entre les parties

### Requirement: Résultat publié en tableau de bord
À la fin de la recherche, le résultat SHALL être publié en tableau de bord privé. Il contient :
- le classement des trios ;
- l'évolution du meilleur taux de victoire par génération ;
- le meilleur deck, sa liste au format texte importable dans l'app et ses Legends ;
- ses matchups contre chaque adversaire, en taux de matchs Bo3 gagnés, avec le détail partie 1 et parties 2-3 ;
- son side de 7 cartes.

Chaque nombre affiché MUST provenir des données de la recherche.

#### Scenario: Liste importable
- **WHEN** la liste texte du meilleur deck est collée dans l'import de deck de l'app
- **THEN** toutes les cartes sont reconnues et le deck est valide

#### Scenario: Méthode affichée
- **WHEN** on ouvre le tableau de bord
- **THEN** il indique :
  - le mode et les volumes de parties ;
  - l'IA utilisée à chaque étape (rapide ou forte, avec son taux d'adoption) ;
  - les limites : méta de la base locale, marge d'erreur, liste adverse déduite en partie 1.
