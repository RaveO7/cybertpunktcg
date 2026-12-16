# Proposition

## Pourquoi

L'IA du simulateur n'apprend aujourd'hui que ses 25 poids d'évaluation, par une stratégie (1+λ) qui teste ses variantes une par une contre le seul champion courant : elle progresse lentement, se suradapte à elle-même, et ses choix de mulligan, de blocage et de dé de Gig restent des règles fixes. Le simulateur ne sait par ailleurs qu'améliorer une liste existante (échanges carte à carte) : il ne peut pas répondre à « quel est le meilleur deck possible ? » en partant de rien, Legends comprises, dans le respect des règles de construction.

## Ce qui change

- **IA évolutive** : l'apprentissage par (1+λ) est remplacé par une population d'IA qui se reproduit par croisement et mutation, génération après génération.
  - Chaque IA est évaluée contre un panthéon d'anciens champions en plus du champion courant, et non plus contre le seul champion.
  - Toutes les parties d'une génération partent ensemble dans le pool de fils de calcul.
- **Politiques apprises** : le génome d'une IA contient, en plus de ses poids d'évaluation :
  - ses poids de réaction (blocages et réactions évalués à part) ;
  - sa règle de mulligan (catégories de mains à renvoyer) ;
  - sa politique de dé de Gig.
- **Adoption du champion** : `poids-appris.json` n'est remplacé que si le nouveau champion bat l'IA en place à plus de 55 % sur 2000 parties neuves. Sinon, le résultat est écrit à part.
  - Les guides et l'étude utilisent désormais l'IA complète (poids et politiques), plus seulement les poids.
- **Recherche du meilleur deck** : une nouvelle commande `meilleur-deck` cherche par algorithme génétique, sur tous les trios de Legends permis :
  - criblage de tous les trios ;
  - évolution des meilleurs trios, de 40 à 50 cartes libres, contre le méta de la base locale et un panthéon des meilleurs decks trouvés ;
  - validation finale, puis side de 7 cartes pour le deck gagnant.
- **Règles de construction respectées**, pour tout deck généré ou modifié (les mêmes que l'app) :
  - 3 Legends de noms distincts ;
  - 40 à 50 cartes ;
  - 3 exemplaires au plus par carte, deck et side compris ;
  - RAM par couleur ;
  - aucune carte « not-legal » ni carte non codée par le simulateur.

  La légalité des cartes est transmise au simulateur ; l'optimisation et le side des guides existants en profitent aussi.
- **Tableau de bord** : une skill de projet `meilleur-deck` lance la recherche puis publie directement le résultat en tableau de bord. On y trouve le classement des trios, l'évolution par génération, le meilleur deck (liste importable dans l'app), ses matchups et son side.

## Capacités

### Nouvelles capacités
- `simulateur-ia` : apprentissage de l'IA du simulateur (génome, population, panthéon, adoption du champion, utilisation par les études et les guides).
- `simulateur-recherche-deck` : recherche du meilleur deck sur tous les trios de Legends, sous les règles de construction de l'app, et publication du résultat.

### Capacités modifiées
Aucune : `decks` décrit les règles côté app, qui ne changent pas. Le simulateur les réutilise.

## Impact

- Code : `scripts/simulateur/`, réservé aux outils et absent du site.
  - `apprentissage.ts` est réécrit.
  - `ia.ts` reçoit les poids de réaction.
  - `decks.ts` charge la légalité, `etude.ts` filtre les cartes illégales.
  - Nouveau dossier `recherche/`.
  - `simulate-matchs.ts` gagne la commande `meilleur-deck`.
- Skill `.claude/skills/meilleur-deck/`. Le format de `poids-appris.json` est étendu ; l'ancien format (poids seuls) reste lisible.
- Réutilise `DECK_RULES` et `isLegal` de `src/lib/deck-rules.ts`, sans les modifier.
- Aucun changement de base, d'interface ni d'API. Niveau de livraison attendu : `aucun`.
- Calcul :
  - entraînement de l'IA : environ 1 h sur 20 cœurs ;
  - recherche complète : environ 3 h (`--echelle` pour un essai rapide).
