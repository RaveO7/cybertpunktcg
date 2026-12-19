# Tâches

## 1. Schéma

- [x] 1.1 Ajouter `User.currency String?` et `Printing.tcgplayerProductId Int?` avec la skill `changement-schema` (SQLite local + Postgres) ; vérifier : `node scripts/prisma.mjs generate` puis `db push` en local réussis, `npm run typecheck` vert

## 2. Règle de prix et taux de change (fonctions pures)

- [x] 2.1 Créer `src/lib/pricing/` : `currencyForCountry`, `resolveDisplayCurrency`, `rateOn`, `convert`, `priceIn` ; vérifier : `tests/unit/pricing.test.ts` couvre France/États-Unis/Japon/Royaume-Uni/pays inconnu, priorité compte > navigateur > pays, taux d'un samedi, repli converti, aucun prix → null

## 3. Imports quotidiens

- [x] 3.1 Confirmer avec l'agent `lecteur-doc` l'URL et le format CSV de l'API de données BCE, puis écrire `src/lib/price-import/exchange-rates.ts` (Zod, upsert `ExchangeRate`, depuis le 2026-01-01 puis depuis le dernier jour connu) ; vérifier : test unitaire du parseur sur un extrait CSV + test `tests/db` sur une copie de la base (upsert idempotent, nettoyage)
- [x] 3.2 Écrire le parseur et la correspondance TCGCSV dans `src/lib/tcgplayer/` (Zod, groupes → extensions, numéro + nom normalisé en réutilisant `productNameKey`, Normal sinon finition unique, jumeaux de langue) ; vérifier : `tests/unit/tcgplayer-match.test.ts` sur des extraits réels (carte Normal+Foil, Foil seul, produit scellé ignoré, groupe inconnu ignoré)
- [x] 3.3 Écrire `src/lib/price-import/tcgplayer.ts` (prix `market` en USD, `previousAmount`, snapshot du jour, `tcgplayerProductId`) et l'appeler depuis l'import, avec les taux BCE, sans faire échouer Cardmarket en cas d'erreur (`reportError`) ; vérifier : test `tests/db` sur copie de la base (deux jours d'import → deux snapshots et prix précédent ; panne TCGCSV simulée → Cardmarket importé) + `npx tsx --env-file=.env scripts/import-prices.ts` en local, nombre de produits reconnus affiché

## 4. Catalogue et compte

- [x] 4.1 Ajouter au catalogue `tcgplayerPrice`, `previousTcgplayerPrice`, `tcgplayerProductId` et `exchangeRates` (types, `src/lib/catalog.ts`, schéma de réponse client, fixtures de test) ; vérifier : `tests/unit/api-responses.test.ts` et les tests du catalogue verts
- [x] 4.2 Exposer `currency` dans `toPublicUser` et ajouter `PATCH /api/auth/account` (Zod dans `src/lib/api-schemas/`, `userId` de la session) ; vérifier : test `tests/db` (enregistrement, null = automatique, valeur invalide refusée, sans session 401) + garde dans `tests/db/security.test.ts`

## 5. Monnaie d'affichage côté client

- [x] 5.1 Remplacer `UserPreferences.currency` par `displayCurrency: "auto" | CurrencyCode` ; résoudre la monnaie dans `PreferencesProvider` (compte, puis navigateur, puis cookie pays) ; synchroniser avec le compte via `api()` ; supprimer l'ancien champ et ses usages ; vérifier : tests unitaires des préférences (ancienne clé ignorée, parse) verts
- [x] 5.2 Remplacer le réglage « devise par défaut » par « Monnaie » (Automatique, €, $, £) dans `DefaultsSection` ; devise d'achat par défaut = monnaie résolue (formulaires d'ajout, import CSV) ; textes dans les 5 langues ; vérifier : `npx vitest run tests/unit/i18n-messages.test.ts tests/unit/i18n-rules-terms.test.ts` + capture desktop et mobile de `fr/settings`
- [x] 5.3 Ajouter `useDisplayPrice` et l'indicateur « converti » (5 langues), puis brancher la collection (`CardTile`, statistiques, résumé, barre de sélection), la fiche carte (`PricePanel`, `PrintingsStrip`, `CollectionLines`), le tableau de bord et `TrendBadge` ; vérifier : tests unitaires des composants touchés + captures desktop et mobile de `fr/collection` et d'une fiche carte, en € et en $
- [x] 5.4 Graphique d'historique d'une impression : `loadPrintingPriceHistoryIn` (route historique, paramètre `currency`) fusionne les deux sources et convertit jour par jour côté serveur (`snapshotRowsIn`) ; vérifier : test unitaire de la série convertie + capture de la fiche carte avec graphique en $

## 6. Investissement

- [x] 6.1 `buildInvestmentLines` et les résumés dans la monnaie d'affichage (achat converti au taux du jour d'achat ou d'ajout, plus-value pour toutes les devises) ; vérifier : tests unitaires de `portfolio` (achat en $ affiché en €, achat dans la monnaie, achat sans prix)
- [x] 6.2 Courbe de valeur : `currency` dans `loadPortfolioPriceHistory`, la route (Zod) et la clé de cache ; deux sources + taux par jour ; vérifier : test `tests/db` sur copie de la base (courbe en $ avant le premier import TCGplayer = Cardmarket converti ; changement de monnaie → autre entrée de cache) + `npx tsx scripts/mutate-cache-checks.ts history`
- [x] 6.3 Capture desktop et mobile de `fr/investment` en € et en $, et les regarder

## 7. Liens d'achat

- [x] 7.1 `marketplaceLinks` avec la monnaie : TCGplayer à la place de CardNexus pour le $, fiche produit ou recherche, affiliation par `NEXT_PUBLIC_TCGPLAYER_AFFILIATE_URL` (listée dans la skill `vercel`, le projet n'a pas de `.env.example`) ; vérifier : tests unitaires des liens ($ avec et sans identifiant, € inchangé)

## 8. Vérification d'ensemble

- [x] 8.1 Essai dans l'app locale : cookie pays US puis FR puis GB, choix manuel prioritaire, retour à automatique, connexion sur un deuxième navigateur qui reprend le choix du compte ; compte de test supprimé à la fin
- [x] 8.2 e2e : adapter les tests existants touchés (investissement, réglages) et ajouter un scénario monnaie ($ par choix manuel) ; vérifier : test ciblé vert sur desktop et mobile

## Suivi du circuit

- Relecture par l'agent `relecteur`, archivage du change, commits.
- Accord de l'utilisateur avant la fusion (schéma Prisma modifié), puis livraison `complet` avec test de la preview en lecture seule.
- Ajouter `NEXT_PUBLIC_TCGPLAYER_AFFILIATE_URL` sur Vercel quand l'identifiant Impact sera obtenu.
