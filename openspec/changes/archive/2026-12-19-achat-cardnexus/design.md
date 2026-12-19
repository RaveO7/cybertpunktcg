# Design

## Context

- Les liens de revente sont construits dans `src/lib/marketplace-links.ts` (fonction pure, testée dans `tests/unit/marketplace-links.test.ts`). Seule la liste de souhaits les affiche. L'identifiant partenaire vient de `NEXT_PUBLIC_CARDNEXUS_PARTNER_ID`, figé dans le bundle au build.
- L'import des prix (`src/lib/price-import/import-prices.ts`) produit des `assignments { printingId, amount, productId }` pour les cartes (matcher et jumeaux de langue) et pour les scellés (`sealed.ts`). Il remplace les prix `trend` puis supprime les snapshots des impressions qui ne sont plus cotées. `productId` ne sert qu'aux prix du guide et n'est pas conservé.
- Fiche carte : `src/components/public-site/card-page.tsx` (composant serveur), données de `src/lib/seo/public-catalog.ts` (`pricePrintingId`, `mainPrintingId`, `printings: PublicPrinting[]`), mises en cache une heure.
- Deck : `ShortfallPanel` (client) reçoit `shortfall`, `sideboard` et `printingsByCard` (des `PrintingDTO` de `src/lib/catalog.ts`). Chaque ligne manquante porte `cheapestPrintingId`. Le panneau a déjà « copier la liste » (`copyText` de `decks/ui.tsx`) et « Compléter ma collection ».
- Doc CardNexus (docs.cardnexus.com/affiliates) : `/{mpId}/cm/{id}`, `/{mpId}/{termes}`, `/{mpId}/products/cm/{id.qté.langue.finition~…}` (400 lignes max, lignes invalides ignorées), qui ouvre le Cart Wizard avec la liste sélectionnée. Aucun équivalent sans `mpId`. La page `https://cardnexus.com/cart-wizard` existe, sans paramètre de liste.

## Goals / Non-Goals

**Goals:**
- Un seul module construit tous les liens CardNexus (fiche, tableau, deck, liste de souhaits), donc un seul jeu de tests.
- L'id Cardmarket est connu sans requête supplémentaire au rendu : il voyage dans les DTO déjà chargés.

**Non-Goals:**
- Résoudre les ids par l'API CardNexus (`POST /v1/products/resolve`) : l'id Cardmarket suffit au lien `/cm/`.
- Ajouter au panier sans passer par le Cart Wizard : CardNexus ne l'expose pas. Le dernier clic (« Add all to cart ») reste chez CardNexus.

## Decisions

1. **Champ `Printing.cardmarketProductId Int?`** (sans index : jamais filtré), rempli par l'import.
   - Alternative écartée : un fichier de correspondance généré. Il serait périmé entre deux déploiements, alors que le cron tourne chaque jour en production.
   - Alternative écartée : réutiliser `Price` (une ligne `kind: "cardmarketId"`). Un id dans un montant `Decimal`, c'est détourner le modèle.
   - Écriture : après le remplacement des prix, lire `{ id, cardmarketProductId }` des impressions actives, comparer aux assignments, puis ne mettre à jour que les différences (regroupées par id produit, `updateMany`). Les impressions qui ne sont plus reliées repassent à `null`. Le premier import écrit quelques milliers de lignes ; les suivants, presque rien. Si l'import n'a aucun assignment (fichiers absents), il s'arrête déjà avant : les ids restent en place.
   - Une impression reliée par l'appariement approximatif du matcher (`pickSpread`) reçoit l'id de ce même appariement : le lien mène au produit dont le prix est affiché, ce qui reste cohérent.

2. **`marketplace-links.ts` gagne deux fonctions pures** :
   - `cardnexusHref({ englishName, cardmarketProductId }, locale, partnerId?)` : produit, recherche affiliée ou recherche publique, selon la spec `catalog/affiliate-purchase`. `marketplaceLinks` l'utilise pour son entrée CardNexus, donc la liste de souhaits passe aussi au lien `/cm/` quand l'id est connu.
   - `cardnexusCart(items: { cardmarketProductId: number | null; quantity: number }[], partnerId)` → `{ href, excludedCopies }` : regroupement par id, limite de 400 lignes, exclusions comptées.
   - L'identifiant partenaire, lu une fois (`ENV_AFFILIATES`), reste injectable dans les tests. Une fonction `cardnexusPartnerId()` l'expose aux composants pour décider du repli.

3. **DTO** : `cardmarketProductId: number | null` ajouté à `PrintingDTO` (`catalog.ts`) et à `PublicPrinting` (`public-catalog.ts`). Si `src/lib/api-responses.ts` valide les impressions, son schéma suit, avec un test de concordance.

4. **Fiche carte (serveur)** : un lien `<a>` « Acheter » dans la rangée d'actions (mêmes classes que « Retour à la liste »), vers l'impression `pricePrintingId ?? mainPrintingId`. Dans le tableau des impressions, une colonne finale avec un petit lien « CardNexus » et un `aria-label` (« Acheter {set} {numéro} {langue} sur CardNexus »). Pas de JavaScript : HTML statique, compatible avec le cache d'une heure.

5. **Deck (client)** : nouveau composant `src/components/decks/BuyMissingButton.tsx`, placé dans `ShortfallPanel` à côté de « Compléter ma collection » (qui fait déjà 164 lignes : la logique d'achat n'y entre pas).
   - Avec l'identifiant et au moins une carte avec id : un `<a target="_blank" rel="sponsored noopener noreferrer">` vers le lien panier, plus la mention des exemplaires exclus. Un lien plutôt qu'un `window.open` : pas de bloqueur de fenêtres, et le clic du milieu fonctionne.
   - Sinon (repli) : un `<button>`. Au clic, `window.open(cart-wizard)` est appelé tout de suite, dans le geste de l'utilisateur, pour échapper aux bloqueurs ; puis `copyText(liste)` et un message (`role="status"`) : copiée, ou échec de la copie.
   - La liste copiée utilise le nom anglais (`canonicalName`), celui que CardNexus indexe, au format « quantité nom ». Le sideboard est inclus, comme pour « Compléter ma collection ».

## Risks / Trade-offs

- [Le programme `/cm/` ne reconnaît pas un id Cardmarket du catalogue Cyberpunk] → la doc dit qu'une ligne inconnue est ignorée, et le reste s'ouvre. À contrôler sur une carte en production une fois l'identifiant configuré (hors de notre portée tant qu'il manque).
- [Schéma modifié : le build de production lance `db push`] → colonne nullable ajoutée, sans perte. Accord de l'utilisateur demandé avant la fusion (règle du projet).
- [Ids vides en production jusqu'au premier cron après le déploiement (5 h UTC)] → les liens se rabattent sur la recherche par nom ; pas de lien cassé. Un import manuel peut être lancé après la fusion.
- [Bloqueur de fenêtres au repli] → `window.open` appelé de façon synchrone dans le clic, avant l'`await` de la copie.

## Migration Plan

1. Fusion (après accord sur le schéma) : `db push` ajoute la colonne en production.
2. Le cron d'import suivant remplit les ids (ou un import déclenché à la main).
3. Le jour où `NEXT_PUBLIC_CARDNEXUS_PARTNER_ID` est ajoutée sur Vercel puis redéployée, les liens deviennent affiliés, sans changement de code.
4. Retour arrière : retirer le code. La colonne peut rester (nullable, ignorée).
