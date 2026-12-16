# Proposition : ouverture des produits scellés

## Pourquoi

Le site s'adresse aussi aux collectionneurs qui achètent du scellé et l'ouvrent. Les produits scellés sont déjà au catalogue : importés de Cardmarket comme des « cartes » de type `Sealed` (sets `sealed-*`), avec leur prix tendance. On peut donc déjà les mettre en collection, et le tableau de bord a un mode « Scellé ». Mais rien ne permet de dire « j'ai ouvert ce booster » ni « voici ce que j'ai eu dedans ». Pour l'instant, un produit ouvert ne peut que disparaître de la collection, ce qui efface aussi son passé de la courbe d'investissement. Le collectionneur ne voit donc ni ses ouvertures, ni leur rentabilité, ni l'évolution réelle de sa collection.

## Ce qui change

- **Marquer un produit scellé comme ouvert** depuis sa ligne de collection (fiche du produit). Seuls les produits de type `Sealed` sont concernés : boosters, displays, starter decks, kits. Les lots de cartes (type `Lot`) ne s'ouvrent pas. L'ouverture prend un exemplaire de la ligne et garde son prix et sa date d'achat. La date d'ouverture vaut aujourd'hui par défaut et peut être modifiée.
- **Saisie facultative du contenu** : les cartes obtenues, choisies dans le catalogue (cartes seulement, pas de scellé), avec leur quantité, leur langue et leur état. Une case cochée par défaut, « ajouter à ma collection », les ajoute en collection en une fois, datées du jour de l'ouverture.
- **Journal des ouvertures** sur la page Investissement. Pour chaque ouverture : date, produit, coût (prix d'achat saisi), valeur actuelle des cartes obtenues (prix tendance Cardmarket déjà importés) et écart. Seules les valeurs connues sont affichées : aucun prix n'est inventé.
- **Courbe d'investissement fidèle** : un produit ouvert compte dans la courbe de son achat jusqu'au jour de l'ouverture, puis en sort. Les cartes obtenues y entrent ce jour-là. Le coût du produit reste dans le montant investi, puisque l'argent a bien été dépensé. Un repère « ouverture » s'affiche sur la courbe, comme les repères d'achat existants.
- **Annuler une ouverture** : le produit revient dans la collection. Les cartes déjà ajoutées y restent, et l'utilisateur les retire lui-même s'il le souhaite.

### Hors périmètre (données absentes du site)

- Contenu type d'un produit (nombre de boosters d'une display, cartes d'un starter) : non connu, aucune saisie automatique. Ouvrir une display en 24 boosters n'est pas prévu.
- Lien entre un produit scellé et l'extension de ses cartes : non stocké (`idExpansion` Cardmarket non importé). Le choix des cartes porte sur tout le catalogue.
- Statistiques de tirage (taux de rares par booster, comparaison entre joueurs).
- Partage des ouvertures (classeur partagé), export CSV des ouvertures, ouverture hors ligne (l'action demande une connexion).

## Capacités

### Nouvelles capacités
- `collection/sealed-openings` : ouvrir un produit scellé possédé, enregistrer son contenu, consulter et annuler ses ouvertures, et leur effet sur la courbe d'investissement.

### Capacités modifiées
- Aucune : la courbe d'investissement n'a pas encore de spec. Ses nouvelles exigences sont décrites dans `collection/sealed-openings`.

## Impact

- **Schéma Prisma** : deux nouveaux modèles, `SealedOpening` (ouverture) et `SealedOpeningCard` (cartes obtenues), liés à `User` (cascade) et `Printing`. Changement uniquement additif. Il faut ton accord avant la fusion (le build de prod lance `db push`).
- **Serveur** : domaine `src/lib/sealed-opening/` (service, repository, errors), schémas Zod dans `src/lib/api-schemas/`, routes `/api/sealed-openings`. `src/lib/investment-history.ts` gère la fin de détention et les repères d'ouverture, et le cache `PortfolioHistoryCache` les prend en compte dans son empreinte.
- **Client** : action « Ouvrir » dans `src/components/card-modal/CollectionLines.tsx`, nouvelle feuille d'ouverture (sélection des cartes), journal et repères dans `src/components/InvestmentScreen.tsx` et `src/components/investment/`.
- **i18n** : nouvelles clés dans les 5 langues.
- **Tests** : `tests/db` (service, sécurité `userId`, courbe), unitaires (calcul de l'historique), e2e (ouverture depuis la fiche, desktop et mobile).
