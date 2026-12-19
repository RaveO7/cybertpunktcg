# Design

## Contexte

- Les prix viennent seulement de Cardmarket (`src/lib/price-import/`, cron quotidien à 05:00 UTC). Ils sont stockés dans `Price` et `PriceSnapshot`, qui portent déjà une source (`PriceSource`) et une monnaie (`currency`, « EUR » par défaut).
- La table `ExchangeRate` (taux BCE pour 1 €, un par jour) existe déjà mais n'est plus utilisée depuis le retrait d'une ancienne fonction de devises (commit 27d4628d). Elle a été gardée pour ne pas casser le build de production.
- Le catalogue (`src/lib/catalog.ts`, `unstable_cache` avec le tag `CATALOG_CACHE_TAG`) donne à chaque impression `marketPrice` et `previousMarketPrice`, en euros implicites.
- Les réglages sont dans `src/lib/preferences.ts` (`localStorage`, clé `cptcg-preferences`). Le champ `currency` y sert seulement de devise d'achat par défaut. Les devises gérées sont `CURRENCIES = EUR | USD | GBP` (`src/lib/parse.ts`).
- Le pays est déjà connu : `src/proxy.ts` pose le cookie `cptcg-country` (lisible côté client) depuis `x-vercel-ip-country`.
- Investissement : `src/lib/investment/portfolio.ts` (côté client) et `src/lib/investment-history.ts` (courbe côté serveur, cache `PortfolioHistoryCache` par `scope`) n'ont de plus-value que pour les achats en €.
- TCGCSV (vérifié le 2026-12-19) : catégorie 92 « Cyberpunk TCG », 16 groupes. `…/92/<groupId>/products` donne le nom, l'URL du produit TCGplayer et `extendedData` (Number, Rarity). `…/92/<groupId>/prices` donne `productId`, `marketPrice`, `lowPrice`, `midPrice` et `subTypeName` (Normal | Foil). Mise à jour quotidienne. TCGCSV demande de mettre en cache, ce que fait l'appel d'une seule fois par jour.

## Objectifs / Non-objectifs

**Objectifs** : prix TCGplayer et taux BCE importés chaque jour ; une règle unique « prix d'une impression dans une monnaie un jour donné », utilisée par le client et par le serveur ; monnaie d'affichage (pays, sinon choix manuel prioritaire et synchronisé avec le compte) ; investissement converti ; lien TCGplayer affilié pour le $.

**Non-objectifs** :
- alertes de la liste de souhaits dans une autre monnaie que l'€ ;
- fiches publiques et données structurées SEO (restent sur Cardmarket en €) ;
- monnaies autres que €, $ et £ ;
- reconstitution de l'historique TCGplayer antérieur au premier import ;
- prix TCGplayer des produits scellés (lots, boîtes).

## Décisions

### 1. Source TCGplayer = TCGCSV, nouvelle `PriceSource` « tcgplayer »
L'import ajoute une étape `importTcgplayerPrices(prisma)` (`src/lib/price-import/tcgplayer.ts`, parse et correspondance dans `src/lib/tcgplayer/`), appelée par le cron après Cardmarket. Une erreur à cette étape est signalée par `reportError` et ne fait pas échouer l'import Cardmarket. Les réponses TCGCSV sont validées par Zod.
- `Price` : `kind: "market"`, `currency: "USD"`, `previousAmount` géré comme pour Cardmarket.
- `PriceSnapshot` : un point par jour.
- Correspondance : extension (`groupId` → code d'extension par une table de correspondance nom de groupe → `Set.name`, les groupes inconnus étant ignorés), numéro (`extendedData.Number`, sans les zéros de tête), puis nom normalisé (réutiliser `productNameKey` de `src/lib/cardmarket/keys.ts` s'il convient, sinon l'extraire dans un module commun plutôt que de le dupliquer). Prix « Normal », sinon la seule finition présente. Les jumeaux de langue reçoivent le prix de l'impression anglaise (même logique que `languageTwinAssignments`).
- Alternative écartée : l'API officielle TCGplayer (fermée aux nouveaux développeurs) et le parcours du site (interdit par les CGU).

### 2. Identifiant de produit TCGplayer sur `Printing`
Nouveau champ facultatif `Printing.tcgplayerProductId Int?`, renseigné par l'import. Il sert au lien direct vers la fiche produit. L'URL est reconstruite comme `https://www.tcgplayer.com/product/<id>`, et TCGplayer redirige vers l'adresse complète.

### 3. Taux BCE depuis l'API de données de la BCE
`src/lib/price-import/exchange-rates.ts` lit `https://data-api.ecb.europa.eu/service/data/EXR/D.USD+GBP.EUR.SP00.A?startPeriod=<date>&format=csvdata` : au premier import depuis le 2026-01-01, ensuite depuis le dernier jour connu. La réponse CSV est validée, puis les lignes sont écrites dans `ExchangeRate` par upsert (`currency`, `day`). Une erreur est signalée et n'interrompt pas l'import. L'URL et le format exacts sont à confirmer à la première tâche (agent `lecteur-doc`).

### 4. Données envoyées au client
- `PrintingDTO` gagne `tcgplayerPrice`, `previousTcgplayerPrice` (en USD) et `tcgplayerProductId`. `marketPrice` reste le prix Cardmarket en €, pour ne pas toucher aux fiches publiques ni aux alertes.
- `CatalogDTO` gagne `exchangeRates: { day: string; usd: number; gbp: number }[]`, du 2026-01-01 à aujourd'hui (environ 260 lignes par an, poids négligeable). Le catalogue est déjà revalidé après chaque import.

### 5. Règle de prix pure, partagée client/serveur
`src/lib/pricing/` (fonctions pures, testées) :
- `currencyForCountry(country)` : liste des pays européens → EUR, GB → GBP, tout autre pays connu → USD, inconnu → EUR.
- `resolveDisplayCurrency({ accountChoice, storedChoice, country })` : compte, puis navigateur, puis pays.
- `rateOn(rates, day, currency)` : taux du jour, sinon du dernier jour coté avant.
- `convert(amount, from, to, rates, day)` : passe par l'€.
- `priceIn(currency, { cardmarketEur, tcgplayerUsd }, rates, day)` → `{ amount, converted } | null` : source native (EUR → Cardmarket, USD → TCGplayer, GBP → aucune source native, donc Cardmarket converti), sinon l'autre source convertie.
- Un hook client `useDisplayCurrency()` lit la monnaie résolue dans `PreferencesProvider` et les taux dans le catalogue. Le catalogue est converti une fois (`toDisplayCatalog`) et les composants formatent avec `useDisplayFormat()`. Un petit indicateur « converti » est ajouté (clé i18n, `title` / texte accessible).

### 6. Préférence de monnaie
- `UserPreferences.currency` est remplacé par `displayCurrency: "auto" | CurrencyCode` (défaut « auto »). Le nouveau nom évite de relire l'ancienne valeur, qui n'était qu'une devise d'achat par défaut et valait « EUR » pour presque tout le monde, comme un choix manuel. L'ancienne clé est ignorée à la lecture.
- La devise d'achat par défaut (formulaires d'ajout, import CSV) devient la monnaie d'affichage résolue. Le sélecteur de devise d'achat du formulaire reste.
- Compte : nouveau champ `User.currency String?` (null = automatique), exposé par `toPublicUser` et donc par `/api/auth/session`. `PATCH /api/auth/account { currency: "EUR" | "USD" | "GBP" | null }`, avec un schéma Zod dans `src/lib/api-schemas/` et `userId` tiré de la session. Au chargement de la session, une valeur du compte remplace la préférence locale. Un changement fait en étant connecté est enregistré localement tout de suite, puis envoyé par `api()`. Hors ligne, l'erreur est affichée et la valeur locale reste.
- Le réglage est placé dans `src/components/settings/DefaultsSection.tsx`, à l'endroit de l'actuelle « devise par défaut ».

### 7. Investissement converti
- `buildInvestmentLines` reçoit la monnaie et les taux. La valeur est `priceIn(currency, …, today)`. L'achat est `convert(purchase, purchaseCurrency, currency, rates, purchasedAt ?? addedAt)`. La plus-value est calculée pour toutes les devises.
- Courbe : `loadPortfolioPriceHistory` reçoit `currency`. Les lignes de snapshot des deux sources et les taux sont lus en base, puis chaque jour suit `priceIn` au taux du jour, et les coûts sont convertis au taux du jour d'achat. La clé de cache `PortfolioHistoryCache.scope` intègre la monnaie (pas de changement de schéma). La route de l'historique accepte `currency` (Zod).
- L'historique d'une impression passe par `loadPrintingPriceHistoryIn(printingId, currency)` : le serveur fusionne les deux sources et convertit chaque jour au taux du jour (`snapshotRowsIn`, la même règle que la courbe de portefeuille) ; `loadPrintingPriceHistory` (pages publiques) reste en € Cardmarket.

### 8. Liens d'achat
`marketplaceLinks(card, printing, locale, { currency, affiliates })` : pour USD, l'entrée `cardnexus` est remplacée par `tcgplayer`. Le lien vise la fiche produit si `tcgplayerProductId` est connu, sinon `https://www.tcgplayer.com/search/cyberpunk-tcg/product?q=<nom anglais>`. Affiliation : variable `NEXT_PUBLIC_TCGPLAYER_AFFILIATE_URL` (lien de base Impact, par exemple `https://tcgplayer.pxf.io/xxxx`). Quand elle est définie, le lien devient `<base>?u=<URL encodée>`, au format des liens profonds Impact, avec `sponsored: true`. La variable est ajoutée à `.env.example`.

## Risques / Compromis

- **Correspondance TCGplayer incomplète** (noms différents, variantes) → mesurée à l'import (nombre de produits reconnus et ignorés dans les journaux). Le repli sur Cardmarket converti évite les trous à l'écran.
- **Pérennité de TCGCSV** (service tiers gratuit) → en cas de panne, les derniers prix connus restent, puis le repli sur Cardmarket converti prend le relais.
- **Licence TCGCSV / CGU TCGplayer** non vérifiées en détail → seuls des chiffres de prix sont affichés, avec la mention de la source « TCGplayer ». Aucune image ni texte TCGplayer n'est repris.
- **Taux de change** : la plus-value des achats en devise bouge avec le taux. C'est voulu (choix de l'utilisateur : tout converti dans sa monnaie).
- **Schéma** : deux champs facultatifs ajoutés (`User.currency`, `Printing.tcgplayerProductId`). Sans perte de données, mais l'accord de l'utilisateur est requis avant la fusion (le build de production lance `db push`).
- **Cache de courbe** : la clé de cache intègre la monnaie, donc une monnaie de plus double au pire le nombre de lignes de cache d'un utilisateur.

## Plan de migration

Livraison complète (schéma et données) : preview testée en lecture seule. Le premier import en production remplit les taux depuis le 2026-01-01 et les premiers prix TCGplayer. Retour arrière : les champs ajoutés sont facultatifs et le code précédent les ignore.

## Questions ouvertes

- Identifiant d'affiliation Impact : à obtenir par l'utilisateur (candidature). Le code fonctionne sans lui.
