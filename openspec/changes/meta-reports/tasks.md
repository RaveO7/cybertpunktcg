# Tâches

## 1. Calculs purs

- [x] 1.1 Créer `src/lib/meta-decks/report-summary.ts` avec quatre fonctions. **Vérifié par** les tests 1.2.
  - `archetypeKey` ;
  - `summarizeArchetypes` ;
  - `topCards` (hors Legends, sideboard et cartes inconnues) ;
  - `compareArchetypes` (archétypes entrés, sortis, déplacés).
- [x] 1.2 Tests unitaires `tests/unit/meta-report-summary.test.ts`. **Vérifié par** `npx vitest run tests/unit/meta-report-summary.test.ts` vert. Cas à couvrir :
  - archétype joué deux fois (2e et 5e place) ;
  - carte dans 8 decks sur 10, moyenne de 2,8 exemplaires ;
  - sideboard ignoré ;
  - carte inconnue ignorée ;
  - archétype nouveau, archétype disparu, archétype en hausse ;
  - aucun rapport précédent.
- [x] 1.3 Titre d'un rapport (`reportTitle`) : un slug hebdomadaire donne le numéro de semaine et l'année ; les autres rapports gardent le nom de l'événement. **Vérifié par** un test unitaire dans le même fichier.

## 2. Lecture en base

- [x] 2.1 Créer `src/lib/meta-decks/reports.ts`. **Vérifié par** les tests 2.2.
  - `listMetaReports` : sans LJD, rapport le plus récent en premier, Legends du 1er ;
  - `getMetaReport` : classement, cartes du deck principal, rapport précédent et suivant du même type, archétypes du précédent ; `null` pour un slug inconnu ou pour LJD.
- [x] 2.2 Tests `tests/db/meta-reports.test.ts` sur une copie de `data/collection.db`, avec des rapports créés puis supprimés dans un `finally`. **Vérifié par** `npx vitest run tests/db/meta-reports.test.ts` vert. Cas à couvrir :
  - ordre de l'index ;
  - LJD exclu ;
  - précédent et suivant du même type ;
  - slug inconnu.

## 3. Routes, pages et fil RSS

- [x] 3.1 Ajouter `/decks/meta/rapports` et `/decks/meta/rapports/[slug]` à `src/i18n/routing.ts` et à `PUBLIC_ROUTES`, sous les clés `metaReports` et `metaReport`. **Vérifié par** `npm run typecheck`.
- [x] 3.2 Créer les composants serveur `src/components/decks/meta/reports/`. **Vérifié par** les captures 5.2.
  - `ReportRanking` ;
  - `ReportArchetypes` ;
  - `ReportTopCards` (liens vers les fiches de cartes) ;
  - `ReportEvolution` ;
  - `ReportNav` (précédent, suivant, index, source).
- [x] 3.3 Page `src/app/[locale]/decks/meta/rapports/[slug]/page.tsx`. **Vérifié par** un essai local sur `/fr/decks/meta/rapports/weekly-meta-2026-w48` et sur `/fr/decks/meta/rapports/ljd-meta-classee` (404).
  - 404 pour un slug inconnu ou pour LJD ;
  - `revalidate = 3600` ;
  - `pageMetadata` de type article, avec titre et description générés ;
  - fil d'Ariane JSON-LD ;
  - déclaration du fil RSS.
- [x] 3.4 Page d'index `src/app/[locale]/decks/meta/rapports/page.tsx` : liste des rapports, métadonnées indexables, déclaration du fil RSS. **Vérifié par** un essai local sur `/fr/decks/meta/rapports`.
- [x] 3.5 Lien « Rapports du méta » dans l'en-tête de `/decks/meta`. **Vérifié par** la capture de `/fr/decks/meta` (desktop et mobile).
- [x] 3.6 Fil RSS `src/app/rss/meta/[file]/route.ts` (`/rss/meta/<langue>.xml`). **Vérifié par** un test unitaire de la fonction qui produit le XML (échappement, liens absolus, ordre) et par `curl` en local sur `/rss/meta/fr.xml` et `/rss/meta/xx.xml` (404).
  - 20 rapports au plus, liens absolus, XML échappé ;
  - 404 pour une langue inconnue ;
  - `Cache-Control` d'une heure.

## 4. Traductions et référencement

- [x] 4.1 Ajouter les libellés dans `src/i18n/messages/{fr,en,de,es,it}/decks.json` (clés `reports.*`). **Vérifié par** le test de parité des traductions et par `npm run typecheck`. Libellés :
  - titres, dont « Méta de la semaine {week} — {year} » ;
  - sections ;
  - évolution (nouveau, sorti, hausse, baisse) ;
  - navigation ;
  - meta title et meta description ;
  - titre et description du fil RSS.
- [x] 4.2 Sitemap (`src/lib/seo/sitemap.ts`) : l'index, daté par l'import le plus récent, et une entrée par rapport hors LJD, datée par `importedAt`, dans les 5 langues. **Vérifié par** de nouveaux cas dans `tests/db/seo.test.ts` (présence dans les 5 langues, date, LJD absent).
- [x] 4.3 Balises d'une page de rapport : pas de noindex, canonique, 5 hreflang et x-default, titre de 60 caractères au plus. **Vérifié par** un test dans `tests/db/seo.test.ts`.

## 5. Vérification

- [ ] 5.1 Hooks verts (`npm run verify`, lancé par le hook de fin de tâche ; `verify --full` avant le push).
- [x] 5.2 Captures desktop et mobile, regardées. **Vérifié par** l'examen des captures.
  - Commande : `CAPTURE_SIGNED_OUT=1 CAPTURE_PATHS="fr/decks/meta/rapports,fr/decks/meta/rapports/weekly-meta-2026-w48,fr/decks/meta" npx playwright test capture --project=desktop-chrome --project=pixel`.
- [ ] 5.3 Sur la preview, en lecture seule. **Vérifié par** `smoke-preview.mjs` sans anomalie et un contrôle par script des points suivants :
  - index et dernier rapport réels ;
  - fil RSS valide ;
  - sitemap contenant les rapports ;
  - balises robots, canonique et hreflang.

## Suites du flux de travail

- Après la mise en ligne : l'utilisateur demande l'indexation de `/en/decks/meta/rapports` dans Search Console.
- Archiver le change (`/opsx:archive`) après la livraison.
