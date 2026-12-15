# Tâches : ouverture des produits scellés

## 1. Schéma

- [ ] 1.1 Ajouter `SealedOpening` et `SealedOpeningCard` (et leurs relations inverses sur `User`, `Printing`, `Condition`) via la skill `changement-schema` ; vérifier `node scripts/prisma.mjs db push` sur SQLite local, puis `npm run typecheck`
- [ ] 1.2 Vérifier que la suppression d'un compte emporte ses ouvertures et leur contenu : cas ajouté dans `tests/db/account-delete.test.ts`, qui passe

## 2. Domaine serveur

- [ ] 2.1 Créer `src/lib/sealed-opening/errors.ts` (erreurs typées `not-sealed`, `not-found`, `invalid-date`, `sealed-in-contents`) et `repository.ts` (requêtes avec `userId` dans chaque `where`, retrait par `updateMany` + contrôle de `count`) ; vérifier `npm run typecheck`
- [ ] 2.2 Implémenter `openSealed` dans `service.ts` (transaction : retrait d'un exemplaire, copie des infos d'achat, contenu, ajout facultatif des cartes datées de l'ouverture via la fusion de lignes existante) ; vérifier avec `tests/db/sealed-openings.test.ts` (booster 2 → 1, ligne supprimée à 0, lot refusé, carte refusée, date future refusée, date avant l'achat refusée, contenu avec scellé refusé, option décochée sans effet sur la collection)
- [ ] 2.3 Implémenter la modification du contenu (seules les cartes ajoutées vont en collection) et l'annulation (produit remis avec prix, devise, date, état et langue ; cartes conservées) ; vérifier avec les cas correspondants de `tests/db/sealed-openings.test.ts`
- [ ] 2.4 Implémenter le journal (ordre décroissant, coût, valeur actuelle au prix tendance, écart seulement si les deux sont connus, requêtes groupées sans N+1) ; vérifier avec les cas « rentable » et « coût inconnu » de `tests/db/sealed-openings.test.ts`
- [ ] 2.5 Vérifier l'ouverture simultanée du dernier exemplaire (deux appels en parallèle : un seul réussit) dans `tests/db/sealed-openings.test.ts`

## 3. API

- [ ] 3.1 Ajouter les schémas Zod dans `src/lib/api-schemas/sealed-openings.ts` (exportés par `index.ts`) ; vérifier avec un test unitaire de validation (`tests/unit/sealed-openings-schema.test.ts` : quantité ≥ 1, date au format jour, `addToCollection` obligatoire)
- [ ] 3.2 Créer `src/app/api/sealed-openings/route.ts` (GET journal, POST ouverture) et `src/app/api/sealed-openings/[id]/route.ts` (PATCH, DELETE) avec `requireUser`, `limitUserWrites`, erreurs traduites ; vérifier avec des cas dans `tests/db/routes.test.ts` (401 sans session, 400 sur entrée invalide, 404 sur id inconnu)
- [ ] 3.3 Garde d'accès : annuler, modifier ou lire l'ouverture d'un autre compte → 404 sans modification ; cas dans `tests/db/security.test.ts` puis mutation avec la skill `test-mutation` sur le `userId` du repository (la mutation doit faire échouer le test)

## 4. Courbe d'investissement

- [ ] 4.1 Ajouter `untilDay` à `OwnedQuantity` et l'appliquer à la valeur (pas à l'investi) dans `src/lib/price-history.ts` ; vérifier avec un test unitaire dans `tests/unit/` (booster acheté le 1er, ouvert le 10 : valeur comptée du 1er au 9, investi conservé après le 10)
- [ ] 4.2 Ajouter les ouvertures du périmètre dans `loadPortfolioPriceHistory` (filtres set et langue, exclues d'une sélection `itemIds`) et inclure `untilDay` dans l'empreinte du cache ; vérifier dans `tests/db/history-cache.test.ts` (sur une copie de la base) qu'ouvrir puis annuler change l'empreinte et la courbe ; `npx tsx scripts/mutate-cache-checks.ts history` reste vert
- [ ] 4.3 Renvoyer `openings` dans `/api/investment/history` (jour, produit, coût, valeur des cartes obtenues) et mettre à jour son schéma de réponse ; vérifier avec un cas dans `tests/db/routes.test.ts`

## 5. Interface

- [ ] 5.1 Ajouter les textes dans les 5 langues (`fr` de référence, `en`, `de`, `es`, `it`) : action « Ouvrir », feuille d'ouverture, case « ajouter à ma collection », journal, repère d'ouverture, message hors ligne, erreurs typées, rappel lors de l'annulation ; vérifier que le test de cohérence i18n passe (`npm run test:unit`)
- [ ] 5.2 Ajouter le client API et l'application des lignes renvoyées au `CollectionProvider` (sans passer par la file hors ligne ; bouton désactivé hors ligne) ; vérifier `npm run typecheck`
- [ ] 5.3 Créer `src/components/sealed-opening/OpenSealedSheet.tsx` (date, recherche de cartes sur le catalogue chargé, limitée à 30 résultats et sans scellé, quantité, langue, état, case cochée par défaut ; plein écran sur mobile, dialogue sur desktop) ; vérifier par les captures desktop et mobile de la feuille ouverte
- [ ] 5.4 Dans `src/components/card-modal/CollectionLines.tsx` : bouton « Ouvrir » sur les lignes d'un produit `Sealed` seulement, liste « Ouvertures de ce produit » avec modification et annulation ; vérifier les captures de la fiche d'un booster et d'un lot (pas de bouton) sur desktop et mobile
- [ ] 5.5 Créer `src/components/sealed-opening/OpeningsJournal.tsx` sur la page Investissement (masqué sans ouverture ; tableau sur desktop, cartes sur mobile ; valeurs inconnues vides ; phrase d'aide sur le périmètre « Scellé ») ; vérifier avec `CAPTURE_PATHS="fr/investissement" npx playwright test capture --project=desktop-chrome --project=pixel`
- [ ] 5.6 Passer `ChartPurchase` en union discriminée achat/ouverture et afficher le repère et l'info-bulle d'ouverture (`attachPurchases`, `ChartTooltip`) ; vérifier avec le test unitaire de `chart-range` mis à jour et une capture de la courbe avec une ouverture
- [ ] 5.7 e2e `tests/e2e/sealed-openings.spec.ts` (fixture `account`) : ajouter un booster, l'ouvrir avec 2 cartes, voir les cartes en collection et l'ouverture au journal, annuler et voir le booster revenu ; vérifier qu'il passe sur `desktop-chrome` et `pixel`

## 6. Intégration

- [ ] 6.1 Essai complet dans l'app locale (`next dev`) avec un compte `@example.com` supprimé à la fin : ouverture, contenu complété après coup, courbe et repère, annulation ; vérifier les captures desktop et mobile de la fiche produit et de la page Investissement
- [ ] 6.2 `npm run verify` vert (hook de fin de tâche)

## Suite du workflow

- Livraison en circuit `complet` (schéma) : preview testée en lecture seule, **accord de l'utilisateur avant la fusion** (`prisma/schema.prisma` modifié).
- Archiver le change après la mise en production.
