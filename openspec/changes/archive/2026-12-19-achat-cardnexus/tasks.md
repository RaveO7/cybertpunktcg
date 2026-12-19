# Tasks

## 1. Id Cardmarket des impressions

- [x] 1.1 Ajouter `cardmarketProductId Int?` au modèle `Printing` (skill `changement-schema`), puis `node scripts/prisma.mjs db push` en local et `generate`. Vérification : `npm run typecheck` sans erreur et colonne présente dans `data/collection.db`.
- [x] 1.2 Écrire l'id dans l'import des prix (`import-prices.ts`) : différences seulement, regroupées par id produit, remise à `null` des impressions qui ne sont plus reliées. Vérification : nouveau cas dans `tests/db/price-import.test.ts` (copie de la base, id écrit, id remplacé, id remis à null), `npm run test:db -- price-import` vert.
- [x] 1.3 Exposer `cardmarketProductId` dans `PrintingDTO` (`catalog.ts`) et `PublicPrinting` (`public-catalog.ts`), et dans le schéma de réponse API s'il en valide les champs. Vérification : typecheck, `npx vitest run tests/unit/api-responses.test.ts`.

## 2. Liens CardNexus

- [x] 2.1 Tests d'abord dans `tests/unit/marketplace-links.test.ts` : lien produit `/cm/{id}`, recherche affiliée sans id, recherche publique sans identifiant (fr / de→en), lien panier (regroupement, exclusion des cartes sans id, limite de 400 lignes), entrée CardNexus de `marketplaceLinks` en `/cm/` quand l'id est connu. Vérification : les nouveaux tests échouent avant le code.
- [x] 2.2 Implémenter `cardnexusHref`, `cardnexusCart` et l'accès à l'identifiant partenaire dans `src/lib/marketplace-links.ts`, puis faire utiliser `cardnexusHref` par `marketplaceLinks`. Vérification : `npx vitest run tests/unit/marketplace-links.test.ts` vert.

## 3. Fiche carte

- [x] 3.1 Bouton « Acheter » dans la rangée d'actions de `card-page.tsx` (impression `pricePrintingId ?? mainPrintingId`, `rel` selon le caractère affilié), et colonne d'achat par impression dans le tableau, avec `aria-label`. Vérification : typecheck et rendu de la fiche en local (`/fr/cartes/<slug>`).
- [x] 3.2 Clés de traduction de la fiche (bouton, en-tête de colonne, nom accessible) en fr puis en, de, es, it. Vérification : `npx vitest run tests/unit/i18n-messages.test.ts tests/unit/i18n-rules-terms.test.ts`.
- [x] 3.3 Captures desktop et mobile d'une fiche carte (`CAPTURE_SIGNED_OUT=1 CAPTURE_PATHS="fr/cartes/<slug>"`), regardées.

## 4. Fiche du deck

- [x] 4.1 Fonction pure qui transforme les manquantes (deck + sideboard) en éléments de panier (id Cardmarket du tirage le moins cher, quantité) et en liste texte « quantité nom anglais », testée dans `tests/unit/` (regroupement, carte sans tirage coté, sideboard inclus). Vérification : test vert.
- [x] 4.2 Composant `src/components/decks/BuyMissingButton.tsx` (lien panier affilié + exemplaires exclus ; repli : ouverture du Cart Wizard, copie, message), branché dans `ShortfallPanel` à côté de « Compléter ma collection », absent si le deck est complet. Vérification : essai en local sur un deck incomplet (repli, puis avec `NEXT_PUBLIC_CARDNEXUS_PARTNER_ID=1111` : URL du lien inspectée).
- [x] 4.3 Clés de traduction des decks (bouton, exemplaires exclus, liste copiée, échec de copie) en fr puis en, de, es, it. Vérification : tests i18n ci-dessus.
- [x] 4.4 Captures desktop et mobile de `fr/decks` avec un deck incomplet (compte de test de la capture), regardées.

## 5. Intégration

- [x] 5.1 Ajouter `cardmarketProductId` à la documentation des variables/achats si elle existe (skill vercel : `NEXT_PUBLIC_CARDNEXUS_PARTNER_ID` déjà citée) et vérifier que la mention d'affiliation des pages légales couvre la fiche et le deck. Vérification : relecture de `legal.json` (fr).
- [x] 5.2 Vérification rapide verte (`npm run verify`, lancée par le hook de fin de tâche).

## Workflow follow-up

- Relecture par l'agent `relecteur`, puis archive du change (`opsx:archive`).
- Accord de l'utilisateur sur la modification de `prisma/schema.prisma` avant la fusion ; import des prix lancé après le déploiement pour remplir les ids en production.
