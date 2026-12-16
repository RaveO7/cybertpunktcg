# Conception : ouverture des produits scellés

## Contexte

Le pourquoi est dans `proposal.md`, le comportement dans `specs/collection/sealed-openings/spec.md`.

État actuel constaté :
- Les produits scellés Cardmarket sont des `Card` (`cardType` `Sealed` ou `Lot`, `externalId` `cardmarket:<idProduct>`). Ils ont un `Printing` par langue (`en`, `fr`), avec `rarity` = `cardType`, dans des `Set` `sealed-*` (`src/lib/price-import/sealed.ts`). Leur prix tendance est importé comme celui des cartes.
- Une ligne de collection (`CollectionItem`) regroupe des exemplaires identiques : tirage × état × prix × date × notes (`src/lib/collection-line.ts`). Les écritures passent par `src/lib/collection-mutate.ts`.
- La courbe (`src/lib/investment-history.ts`) se calcule à partir des `CollectionItem` actuelles. Un exemplaire compte à partir de `purchasedAt` (`OwnedQuantity.fromDay`, `src/lib/price-history.ts`) et jusqu'à aujourd'hui. Un cache par utilisateur et par périmètre (`PortfolioHistoryCache`) est invalidé par une empreinte de la liste possédée.
- La courbe affiche déjà des repères d'achat (`PortfolioPurchase` → `ChartPurchase`, `attachPurchases` dans `src/components/investment/chart-range.ts`).

## Objectifs / Non-objectifs

**Objectifs :**
- Une ouverture = une transaction serveur : retrait de l'exemplaire, enregistrement de l'ouverture et de son contenu, ajout facultatif des cartes à la collection.
- Courbe exacte avant et après l'ouverture, sans régression du cache.
- Réutiliser la recherche de cartes et le catalogue déjà chargés côté client.

**Non-objectifs :**
- Mettre l'ouverture dans la file hors ligne (`offline-queue`) : action rare, en ligne seulement.
- Modifier `CollectionSale` / `SellAlert`, qui restent mis de côté.

## Décisions

### 1. Deux nouveaux modèles plutôt qu'un statut sur `CollectionItem`
```
SealedOpening      id, userId, printingId (produit), quantity=1 implicite,
                   unitCost Decimal?, costCurrency String?, purchasedAt DateTime?,
                   conditionId, notes String?, openedAt DateTime (jour UTC), createdAt, updatedAt
                   user → User (Cascade), printing → Printing (Restrict), condition → Condition (Restrict)
                   @@index([userId, openedAt])
SealedOpeningCard  id, openingId, printingId, conditionId, quantity Int
                   opening → SealedOpening (Cascade), printing (Restrict), condition (Restrict)
                   @@index([openingId])
```
- **Pourquoi** : un champ « ouvert » sur la ligne casserait le regroupement des lignes (`matchLine`), le comptage de la collection et toutes les requêtes `quantity > 0`. Un enregistrement séparé laisse la collection inchangée : le produit ouvert n'y est simplement plus.
- **Alternative écartée** : réutiliser `CollectionSale` (vente à 0 €), qui mélangerait ventes et ouvertures et ferait revivre une fonctionnalité mise de côté.
- Une ouverture porte sur **un** exemplaire. Pour ouvrir 3 boosters, l'utilisateur fait 3 ouvertures, chacune avec son contenu. C'est la façon naturelle de noter « ce que j'ai eu dans ce booster ».
- Copier les informations d'achat de la ligne (`unitCost`, `costCurrency`, `purchasedAt`, `conditionId`, `notes`) permet l'annulation : elle recrée ou complète la ligne d'origine via la fusion existante (`saveCollectionLine` / `matchLine`).
- Changement **additif** : il passe par la skill `changement-schema`. Il faut l'accord de l'utilisateur avant la fusion (`db push` en prod).

### 2. Domaine `src/lib/sealed-opening/` sur le modèle de `src/lib/tournament/`
- `repository.ts` : requêtes Prisma. `userId` figure dans chaque `where`, et le retrait de l'exemplaire se fait par `updateMany({ where: { id, userId, quantity: { gte: 1 } } })` avec contrôle de `count` (pas de vérification puis écriture séparée).
- `service.ts` : règles de gestion (produit `Sealed` uniquement, date ni future ni antérieure à l'achat, contenu sans scellé), dans une `prisma.$transaction` courte.
- Erreurs attendues : `fail()` avec les messages du bloc `api.sealedOpenings` (convention du projet), pas de fichier `errors.ts` à part.
- Un produit est ouvrable si `printing.card.cardType === "Sealed"`. C'est déjà la donnée qui distingue les lots (`Lot`), sans nouvelle colonne.

### 3. API
- `POST /api/sealed-openings` `{ collectionItemId, openedAt?, contents?: [{ printingId, conditionCode, quantity }], addToCollection: boolean }` → ouverture créée + lignes de collection modifiées (pour mettre à jour le `CollectionProvider` sans tout recharger).
- `GET /api/sealed-openings` → journal (ouvertures, contenu, coût). La valeur actuelle des cartes est calculée côté client avec les prix tendance du catalogue déjà chargé (`src/lib/sealed-opening/value.ts`, fonction pure testée), comme le reste de l'écran Investissement.
- `PATCH /api/sealed-openings/[id]` `{ openedAt?, contents?, addToCollection }` → ajout ou correction du contenu. L'ajout à la collection ne porte que sur les cartes **ajoutées** par rapport au contenu précédent.
- `DELETE /api/sealed-openings/[id]` → annulation : le produit est remis en collection, les lignes modifiées sont renvoyées.
- Schémas Zod dans un nouveau `src/lib/api-schemas/sealed-openings.ts`, exportés par `index.ts`. Écritures limitées par `limitUserWrites`, comme `collection/bulk`.

### 4. Courbe : fin de détention
- `OwnedQuantity` reçoit un `untilDay?: string | null` (dernier jour compté). Dans `extendPortfolioHistory`, la valeur compte si `fromDay <= day` et `(untilDay == null || day <= untilDay)`. Le coût (`invested`) reste compté dès `fromDay`, **sans** borne de fin : l'argent dépensé reste investi.
- `loadPortfolioPriceHistory` ajoute à la liste possédée les ouvertures du périmètre : même filtre `setCode` et `language` appliqué au tirage du produit, `untilDay` = veille de `openedAt`. Une sélection d'exemplaires (`itemIds`) n'inclut pas les ouvertures.
- `collectionFingerprint` inclut `untilDay` : ouvrir, modifier ou annuler invalide le cache du périmètre.
- Les cartes ajoutées à la collection sont des `CollectionItem` ordinaires datées de `openedAt`. La courbe les prend déjà en compte.
- **Alternative écartée** : répartir le coût du produit sur les cartes obtenues (prix d'achat calculé). Ce serait arbitraire (quelle carte porte quel coût ?) et faux si l'option « ajouter à la collection » est décochée.

### 5. Repères d'ouverture
- La réponse de `/api/investment/history` reçoit un tableau `openings` (`day`, `printingId`, coût, cartes obtenues), sur le modèle de `purchases`. `ChartPurchase` devient l'union discriminée `ChartMarker` (`kind: "purchase" | "opening"`) : losange pour un achat, anneau pour une ouverture, section dédiée dans l'info-bulle. Pas de second système de repères.

### 6. Interface
- **Fiche du produit** (panneau `SealedOpeningsPanel.tsx` sous « Ma collection ») : bouton « Ouvrir » sur chaque ligne d'un produit `Sealed`, plus une liste « Ouvertures de ce produit » (date, nombre de cartes) qui permet de modifier ou d'annuler.
- **Feuille d'ouverture** (`src/components/sealed-opening/OpenSealedSheet.tsx`) : date (aujourd'hui par défaut) ; recherche de cartes sur le catalogue déjà chargé côté client, avec la même normalisation que la recherche du catalogue (`src/lib/cards/search`) ; liste des cartes choisies avec quantité, langue et état ; case « ajouter à ma collection » cochée. Sur mobile, la feuille occupe tout l'écran (comme `QuickAddSheet`) ; sur desktop, c'est une boîte de dialogue (`use-modal`).
- **Journal** (`src/components/sealed-opening/OpeningsJournal.tsx`) : sur la page Investissement, sous la courbe, masqué s'il n'y a aucune ouverture. C'est un tableau sur desktop et des cartes empilées sur mobile.
- Hors ligne : bouton désactivé avec un message « connexion nécessaire », comme les opérations groupées existantes.

## Risques / Compromis

- [Ouverture d'une ligne pendant qu'une modification hors ligne de cette ligne est en file] → La route renvoie les lignes à jour, et le `CollectionProvider` les applique. Si la ligne n'existe plus côté serveur (`not-found`), un message est affiché et la collection est rechargée.
- [Recherche de cartes lourde sur mobile] → Elle travaille sur le catalogue déjà en mémoire, limitée aux 30 premiers résultats, sans nouvelle requête.
- [Valeur du journal calculée à chaque `GET`] → Requêtes groupées (`in: printingIds`), sans boucle. Le volume d'ouvertures par utilisateur reste faible.
- [Le périmètre « Scellé » de la courbe montre une perte à chaque ouverture : le coût reste, la valeur part] → C'est voulu et cohérent avec l'investi. Le périmètre « Tout » équilibre avec les cartes obtenues. Une phrase d'aide sous la courbe l'explique.
- [Annulation après avoir vendu ou supprimé des cartes obtenues] → L'annulation ne touche jamais aux cartes (spec), donc rien à défaire.

## Plan de migration

1. Schéma additif (`SealedOpening`, `SealedOpeningCard`, relations inverses sur `User`, `Printing`, `Condition`) via `changement-schema`, puis test local SQLite.
2. Livraison en circuit `complet` (branche `feat/`, schéma) : preview testée en lecture seule, **accord de l'utilisateur avant la fusion**, `db push` au build de prod.
3. Retour arrière : retirer l'interface suffit. Les tables vides ou remplies peuvent rester (additif) jusqu'à une suppression décidée plus tard.
