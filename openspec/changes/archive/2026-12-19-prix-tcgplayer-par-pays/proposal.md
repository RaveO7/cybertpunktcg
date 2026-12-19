# Proposition

## Pourquoi

Tous les prix de l'application viennent de Cardmarket, en euros : c'est le marché européen. Un visiteur des États-Unis ou du reste du monde voit des montants qui ne correspondent ni à sa monnaie ni au marché où il achète (TCGplayer). Le jeu est maintenant référencé sur TCGplayer, et ces prix sont republiés chaque jour sur TCGCSV, ce qui permet d'afficher à chacun le prix de son marché, dans sa monnaie, et de proposer un lien TCGplayer qui peut rapporter une commission d'affiliation.

## Ce qui change

- Import quotidien des prix TCGplayer (en $) depuis TCGCSV, à côté de Cardmarket, avec leur propre historique.
- Import quotidien des taux de référence de la BCE (USD et GBP pour 1 €), avec l'historique depuis le début de 2026, pour convertir les montants.
- Monnaie d'affichage choisie automatiquement selon le pays du visiteur :
  - zone Europe : €, prix Cardmarket ;
  - Royaume-Uni : £, prix Cardmarket converti ;
  - États-Unis et reste du monde : $, prix TCGplayer.
- Réglage « Monnaie » (Automatique, €, $, £). Un choix manuel passe toujours avant le pays. Il est enregistré sur le compte de l'utilisateur connecté, et dans le navigateur sinon. Il remplace l'actuel réglage « devise d'achat par défaut » : la devise proposée à l'achat devient la monnaie d'affichage.
- Si la source de la monnaie n'a pas de prix pour une carte, l'autre source est affichée convertie, avec la mention « converti ».
- Écrans de l'application (collection, fiche carte, graphiques, tableau de bord, investissement) dans la monnaie d'affichage.
- Investissement : achats et valeur actuelle convertis dans la monnaie d'affichage, l'achat au taux du jour où il a été fait. Les achats en $ et en £ ont désormais une plus-value, alors qu'aujourd'hui seuls ceux en € en ont une.
- Liens d'achat : quand la monnaie d'affichage est le $, un lien TCGplayer remplace CardNexus. Il est affilié dès qu'un identifiant de partenaire Impact est configuré.

## Capacités

### Nouvelles capacités
- `pricing/market-sources` : sources de prix de marché importées (Cardmarket, TCGplayer) et taux de change de la BCE.
- `pricing/display-currency` : choix de la monnaie d'affichage (pays, choix manuel prioritaire), règle de prix d'une carte dans une monnaie (source native, sinon conversion), affichage dans les écrans de l'application.
- `pricing/marketplace-links` : liens vers les sites d'achat selon la monnaie d'affichage, et leur affiliation.
- `collection/investment` : plus-value calculée dans la monnaie d'affichage, achats convertis au taux du jour de l'achat.

### Capacités modifiées
Aucune. Les alertes de la liste de souhaits restent sur le prix Cardmarket en € (`wishlist/price-alerts` inchangée). Les fiches cartes publiques gardent le seul prix Cardmarket (`catalog/public-cards` inchangée).

## Impact

- **Schéma Prisma** : deux champs facultatifs, `User.currency` (choix manuel ; vide = automatique) et `Printing.tcgplayerProductId` (lien direct vers la fiche TCGplayer). Ajouts sans perte de données, mais il faut l'accord de l'utilisateur avant la fusion. Les tables `Price`, `PriceSnapshot`, `PriceSource` (source et monnaie par prix) et `ExchangeRate` existent déjà.
- **Import** : nouveau module TCGCSV et import BCE dans `src/lib/price-import/`, appelés par le cron quotidien existant.
- **Catalogue** : `PrintingDTO` porte le prix TCGplayer, et le catalogue porte les taux de change.
- **API** : `PATCH /api/auth/account` pour la monnaie choisie ; la session renvoie ce choix.
- **Client** : `src/lib/preferences.ts`, réglages, formatage des montants dans une dizaine de composants, `src/lib/investment/portfolio.ts`, `src/lib/investment-history.ts`, `src/lib/marketplace-links.ts`.
- **Variable d'environnement** : `NEXT_PUBLIC_TCGPLAYER_AFFILIATE_URL` (facultative, lien de base Impact).
- **Traductions** : 5 langues.
- **Services externes** : tcgcsv.com et le site de la BCE (lecture publique, une fois par jour). L'API officielle TCGplayer n'est pas utilisée (fermée aux nouveaux développeurs), et le site TCGplayer n'est pas parcouru.
