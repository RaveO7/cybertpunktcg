# Tâches : ouverture des produits scellés

## 1. Schéma

- [x] 1.1 Ajouter `SealedOpening` et `SealedOpeningCard` (et leurs relations inverses sur `User`, `Printing`, `Condition`) via la skill `changement-schema` ; vérifier `node scripts/prisma.mjs db push` sur SQLite local, puis `npm run typecheck`
- [x] 1.2 Vérifier que la suppression d'un compte emporte ses ouvertures et leur contenu : cas ajouté dans `tests/db/account-delete.test.ts`, qui passe

## 2. Domaine serveur

- [x] 2.1 Créer `src/lib/sealed-opening/repository.ts` (erreurs attendues par `fail()` et messages du bloc `api.sealedOpenings` dans les 5 langues, pas de fichier `errors.ts` à part) (requêtes avec `userId` dans chaque `where`, retrait par `updateMany` + contrôle de `count`) ; vérifier `npm run typecheck`
- [x] 2.2 Implémenter `openSealed` dans `service.ts` (transaction : retrait d'un exemplaire, copie des infos d'achat, contenu, ajout facultatif des cartes datées de l'ouverture via la fusion de lignes existante) ; vérifier avec `tests/db/sealed-openings.test.ts` (booster 2 → 1, ligne supprimée à 0, lot refusé, carte refusée, date future refusée, date avant l'achat refusée, contenu avec scellé refusé, option décochée sans effet sur la collection)
- [x] 2.3 Implémenter la modification du contenu (seules les cartes ajoutées vont en collection) et l'annulation (produit remis avec prix, devise, date, état et langue ; cartes conservées) ; vérifier avec les cas correspondants de `tests/db/sealed-openings.test.ts`
- [x] 2.4 Implémenter le journal (ordre décroissant, contenu, coût ; requête unique sans N+1) ; la valeur au prix tendance est calculée côté client à partir du catalogue (tâche 5.5) ; vérifier avec le cas « journal » de `tests/db/sealed-openings.test.ts`
- [x] 2.5 Vérifier l'ouverture simultanée du dernier exemplaire (deux appels en parallèle : un seul réussit) dans `tests/db/sealed-openings.test.ts`

## 3. API

- [x] 3.1 Ajouter les schémas Zod dans `src/lib/api-schemas/sealed-openings.ts` (exportés par `index.ts`) ; vérifier avec un test unitaire de validation (`tests/unit/sealed-openings-schema.test.ts` : quantité ≥ 1, date au format jour, `addToCollection` obligatoire)
- [x] 3.2 Créer `src/app/api/sealed-openings/route.ts` (GET journal, POST ouverture) et `src/app/api/sealed-openings/[id]/route.ts` (PATCH, DELETE) avec `requireUser`, `limitUserWrites`, erreurs traduites ; vérifier avec les cas de route de `tests/db/sealed-openings.test.ts` (401 sans session, 400 sur entrée invalide, 404 sur id d'un autre compte)
- [x] 3.3 Garde d'accès : annuler, modifier ou lire l'ouverture d'un autre compte → 404 sans modification ; cas dans `tests/db/sealed-openings.test.ts` et mutations ajoutées à `scripts/mutate-account-checks.ts` (toutes détectées)

## 4. Courbe d'investissement

- [x] 4.1 Ajouter `untilDay` à `OwnedQuantity` et l'appliquer à la valeur (pas à l'investi) dans `src/lib/price-history.ts` ; vérifier avec un test unitaire dans `tests/unit/` (booster acheté le 1er, ouvert le 10 : valeur comptée du 1er au 9, investi conservé après le 10)
- [x] 4.2 Ajouter les ouvertures du périmètre dans `loadPortfolioPriceHistory` (filtres set et langue, exclues d'une sélection `itemIds`) et inclure `untilDay` dans l'empreinte du cache ; vérifier dans `tests/db/history-cache.test.ts` (sur une copie de la base) qu'ouvrir puis annuler change l'empreinte et la courbe ; `npx tsx scripts/mutate-cache-checks.ts history` reste vert
- [x] 4.3 Renvoyer `openings` dans `/api/investment/history` (jour, produit, coût, cartes obtenues ; la valeur est calculée côté client) et mettre à jour son schéma de réponse ; vérifier par le cas « produit scellé ouvert » de `tests/db/history-cache.test.ts` et la correspondance de type dans `tests/unit/api-responses.test.ts`

## 5. Interface

- [x] 5.1 Ajouter les textes dans les 5 langues (`fr` de référence, `en`, `de`, `es`, `it`) : action « Ouvrir », feuille d'ouverture, case « ajouter à ma collection », journal, repère d'ouverture, message hors ligne, erreurs typées, rappel lors de l'annulation ; vérifier que le test de cohérence i18n passe (`npm run test:unit`)
- [x] 5.2 Ajouter le client API et l'application des lignes renvoyées au `CollectionProvider` (sans passer par la file hors ligne ; bouton désactivé hors ligne) ; vérifier `npm run typecheck`
- [x] 5.3 Créer `src/components/sealed-opening/OpenSealedSheet.tsx` (date, recherche de cartes sur le catalogue chargé, limitée à 30 résultats et sans scellé, quantité, langue, état, case cochée par défaut ; plein écran sur mobile, dialogue sur desktop) ; vérifier par les captures desktop et mobile de la feuille ouverte
- [x] 5.4 Dans un panneau `src/components/card-modal/SealedOpeningsPanel.tsx` de la fiche (`CardModal.tsx` dépasse déjà 400 lignes) : bouton « Ouvrir » sur les lignes d'un produit `Sealed` seulement, liste « Ouvertures de ce produit » avec modification et annulation ; vérifier les captures de la fiche d'un booster et d'un lot (pas de bouton) sur desktop et mobile
- [x] 5.5 Calculer coût, valeur et écart d'une ouverture par une fonction pure testée (`tests/unit/sealed-opening-value.test.ts` : cas « rentable », « coût inconnu », « carte sans prix ») ; créer `src/components/sealed-opening/OpeningsJournal.tsx` sur la page Investissement (masqué sans ouverture ; tableau sur desktop, cartes sur mobile ; valeurs inconnues vides ; phrase d'aide sur le périmètre « Scellé ») ; vérifier avec `CAPTURE_PATHS="fr/investissement" npx playwright test capture --project=desktop-chrome --project=pixel`
- [x] 5.6 Remplacer `ChartPurchase` par l'union discriminée `ChartMarker` (achat / ouverture), afficher l'anneau d'ouverture, sa légende et son info-bulle (`attachMarkers`, `ChartSvg`, `ChartTooltip`) ; vérifier avec le test unitaire `tests/unit/investment-page.test.ts` mis à jour et une capture de la courbe avec une ouverture
- [x] 5.7 e2e `tests/e2e/sealed-openings.spec.ts` (fixture `account`) : ajouter un booster, l'ouvrir avec 2 cartes, voir les cartes en collection et l'ouverture au journal, annuler et voir le booster revenu ; vérifier qu'il passe sur `desktop-chrome` et `pixel`

## 6. Intégration

- [x] 6.1 Essai complet dans l'app locale (serveur de test `next dev` de l'e2e) avec un compte `@example.com` supprimé à la fin : ouverture, contenu complété après coup, courbe et repère, annulation ; vérifier les captures desktop et mobile de la fiche produit et de la page Investissement
- [ ] 6.2 `npm run verify` vert (hook de fin de tâche)

## Suite du workflow

- Livraison en circuit `complet` (schéma) : preview testée en lecture seule, **accord de l'utilisateur avant la fusion** (`prisma/schema.prisma` modifié).
- Archiver le change après la mise en production.
