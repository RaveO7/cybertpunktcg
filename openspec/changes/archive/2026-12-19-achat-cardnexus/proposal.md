# Proposal

## Why

Le programme partenaire CardNexus rémunère chaque achat venu du site (dernier clic, 30 jours). Aujourd'hui, seuls les liens de la liste de souhaits mènent à CardNexus, et seulement par une recherche sur le nom. Or les deux moments où l'on a le plus envie d'acheter sont la fiche d'une carte et un deck incomplet. CardNexus accepte des liens d'affiliation par id produit Cardmarket (`af.cardnexus.link/{mpId}/cm/{id}`) et un lien qui ouvre son Cart Wizard avec toute une liste déjà sélectionnée (`/products/cm/…`). Ces deux liens ont besoin de l'id Cardmarket de chaque impression : l'import des prix le calcule chaque jour, puis le jette.

## What Changes

- L'import quotidien des prix Cardmarket enregistre sur chaque impression cotée l'id du produit Cardmarket auquel il l'a reliée (nouveau champ optionnel sur `Printing`).
- Fiche publique d'une carte : bouton « Acheter » (CardNexus) à côté de « Ajouter à ma collection », pour l'impression dont le prix est affiché. Le tableau des impressions gagne aussi un lien d'achat CardNexus par ligne.
- Fiche d'un deck (récapitulatif des manquantes) : bouton « Acheter les cartes manquantes ». Il ouvre le Cart Wizard de CardNexus avec chaque carte manquante (deck et sideboard) dans la bonne quantité, déjà sélectionnée : le Cart Wizard calcule les vendeurs les moins chers et le panier se remplit en un clic (« Add all to cart »).
- Repli tant que `NEXT_PUBLIC_CARDNEXUS_PARTNER_ID` n'est pas configuré. Fiche : lien de recherche CardNexus (section Cyberpunk, nom anglais), comme celui de la liste de souhaits aujourd'hui. Deck : la liste « quantité nom » est copiée dans le presse-papiers, la page Cart Wizard de CardNexus s'ouvre, et un message dit de coller la liste (CardNexus ne documente aucun lien qui pré-remplit un panier sans identifiant partenaire).
- Une impression sans id Cardmarket (jamais cotée) se rabat sur le lien de recherche par nom (affilié si l'identifiant est configuré). Les cartes manquantes sans id sont retirées du panier, et leur nombre est indiqué.
- Les liens d'affiliation portent `rel="sponsored"` ; la mention d'affiliation des pages légales couvre déjà « Acheter » / CardNexus.

## Capabilities

### New Capabilities
- `catalog/affiliate-purchase` : règles communes des liens d'achat CardNexus (association impression ↔ produit Cardmarket, lien produit, lien panier, repli sans identifiant partenaire, marquage sponsorisé).

### Modified Capabilities
- `catalog/public-cards` : la fiche publique d'une carte propose l'achat (bouton principal et un lien par impression).
- `decks/completion` : la fiche d'un deck incomplet propose d'acheter les cartes manquantes sur CardNexus.

## Impact

- **Schéma** : `prisma/schema.prisma`, nouveau champ `Printing.cardmarketProductId Int?`. Ajout sans perte, mais le build de production lance `db push` : accord nécessaire avant la fusion.
- **Import** : `src/lib/price-import/import-prices.ts` et `sealed.ts` (écriture de l'id) ; le cron `/api/cron/import-prices` le remplit en production dès le premier passage après le déploiement.
- **Code** : `src/lib/marketplace-links.ts` (liens produit et panier), DTO d'impression (`src/lib/types.ts` et les chargeurs du catalogue et des decks), `src/components/public-site/card-page.tsx`, `src/components/decks/ShortfallPanel.tsx` et un nouveau bouton dans `src/components/decks/`.
- **Textes** : nouvelles clés dans les 5 langues (fiche carte, decks).
- **Variables** : `NEXT_PUBLIC_CARDNEXUS_PARTNER_ID`, déjà lue, toujours absente sur Vercel (repli actif tant qu'elle manque).
- Hors périmètre : la page publique d'un deck partagé, la résolution des ids via l'API CardNexus, le choix de la langue ou de la finition dans le panier (toutes langues, toutes finitions).
