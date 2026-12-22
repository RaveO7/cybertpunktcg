---
paths:
  - "tests/**"
  - "scripts/**"
  - "prisma/**"
---
# Tests et scripts

- Vitest : `tests/unit/**` (projet `unit`, sans base) et `tests/db/**` (projet `db`, SQLite, fichiers en parallèle, garde `tests/setup/local-db-only.ts`).
- Projet `db` : `tests/setup/db-copy-per-file.ts` copie `data/collection.db` dans un dossier temporaire pour **chaque fichier** de test et pointe `DATABASE_URL` dessus avant tout import de prisma ; la vraie base n'est jamais ouverte. Un test peut donc écrire sans se soucier des autres fichiers, mais pas supposer des données partagées d'un fichier à l'autre. Dans un même fichier, les tests restent en série (`describe.sequential` si besoin). Fichier lent (> 60 s) : timeout explicite sur le test.
- Test qui modifie des données existantes : `openDatabaseCopy(prefix)` de `tests/helpers/db-copy.ts` dans `beforeAll`, **avant** tout import de `src/lib/prisma`, et `cleanup()` dans `afterAll`.
- Comptes de test : e-mail `…@example.com`, supprimés dans un `finally` / `afterAll` (la suppression du `User` emporte ses données).
- e2e : partir de `tests/e2e/fixtures.ts` (`test`, `account`, `snap`, `settle`, `expectNoHorizontalScroll`) ; le compte est créé et supprimé par la fixture.
- Catalogue de la CI : `tests/fixtures/catalog.json`, régénéré par `npx tsx scripts/export-test-fixtures.ts` après un import important (nouvelle extension).
- Script qui écrit en base : `requireLocalDatabase()` (de `scripts/sql-dump.ts`) en tête, nettoyage dans `main().finally(...)`.
