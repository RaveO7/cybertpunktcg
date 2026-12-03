# Tâches : decks méta

## 1. Récupération et pages modèles
- [x] 1.1 `src/lib/meta-decks/source.ts` : lecture du robots.txt, du plan `/meta/sitemap.xml` et d'une page (identité de l'app, 1 s d'écart, résultat typé) — vérif : tests unitaires avec `fetch` simulé (403, robots qui interdit, plan illisible).
- [x] 1.2 `scripts/import-meta-decks.ts` avec `--dump` — vérif : typecheck ; **l'utilisateur lance `npx tsx scripts/import-meta-decks.ts --dump`** : pages brutes dans `data/meta-decks-dump/` (non versionné), extraits sans pseudo dans `tests/fixtures/meta-decks/`.
- [x] 1.3 Contrôler sur les pages enregistrées que les decks sont dans le HTML (oui : lien « Open in deck builder », Puppeteer inutile).

## 2. Analyse et rapprochement
- [x] 2.1 `parseMetaPage` (sans pseudo) — vérif : tests unitaires sur les fixtures (10 decks hebdo, 8 tournoi, 10 saison, quantités, dates, aucun champ joueur).
- [x] 2.2 Rapprochement des cartes (slug du site, puis normalisation de `normalizeText`) et empreinte de deck — vérif : tests unitaires (carte inconnue, même liste dans un autre ordre → même empreinte).

## 3. Stockage et import
- [x] 3.1 Modèles `MetaEvent`, `MetaDeck`, `MetaDeckCard`, `MetaDeckAppearance` (skill `changement-schema`) — vérif : `node scripts/prisma.mjs db push` local, typecheck.
- [x] 3.2 `src/lib/meta-decks/import.ts` : pages à relire (nouvelles ou < 14 jours, 40 max), réimport idempotent, dédoublonnage, compteurs — vérif : `tests/db/meta-decks-import.test.ts` (copie de base).
- [x] 3.3 Cron `/api/cron/import-meta-decks` + `vercel.json` + `JobStatus` ; script sans option et `--dry-run` — vérif : test de la route (Bearer refusé), typecheck.

## 4. Interface
- [x] 4.1 `DeckCompletion` + grisé sur « Mes decks » (`DeckList`) — vérif : test unitaire `ownedShare`, captures desktop + mobile de `fr/decks`.
- [x] 4.2 `src/lib/meta-decks/read.ts` (liste paginée, tris `recent` / `played`) — vérif : `tests/db/meta-decks-import.test.ts`.
- [x] 4.3 Page `/decks/meta` (ouverte aux visiteurs) + onglets Mes decks / Méta + liste méta (Legends, classements, liens source, « joué X fois », cartes inconnues, complétion si connecté, « Copier dans mes decks ») — vérif : captures desktop + mobile connecté et `CAPTURE_SIGNED_OUT=1`.
- [x] 4.4 Référencement : page non indexée pour l'instant (comme les autres écrans de l'application) ; l'indexation multilingue est un chantier séparé.
- [x] 4.5 Textes `decks` en fr, en, de, es, it — vérif : `npx vitest run tests/unit/i18n-messages.test.ts tests/unit/i18n-rules-terms.test.ts` (197 verts).

## 5. Bout en bout
- [x] 5.1 Import local à partir des pages enregistrées par l'utilisateur (aucun accès au site par Claude) : 3 rapports, 28 classements, aucune carte inconnue ; `/decks/meta` contrôlée en local puis données supprimées.
- [x] 5.2 e2e `tests/e2e/meta-decks.spec.ts` : onglet Méta visiteur et connecté (complétion, grisé, copie, barre dans Mes decks) — vérif : 4/4 sur Chrome desktop + Pixel.
