@AGENTS.md

# Règles du projet

## Commandes de vérification

- **Circuit de livraison** (vérifications, étapes de `/livrer`, que faire en cas d'échec) : `docs/livraison.md`. En bref :
  - Vérification **rapide** (fin de tâche, hook `.claude/hooks/verify-on-stop.mjs`, tout seul) : `npm run verify` = typecheck, lint des fichiers modifiés depuis `origin/main`, Vitest liés, **sans e2e** ; échec → corriger avant de terminer (3 essais max, puis le signaler).
  - Vérification **e2e** (avant le push, par `/livrer`) : `node scripts/verify.mjs --e2e` = e2e sur **desktop-chrome et pixel** en parallèle (build de production) ; les 4 appareils (iPhone, Pixel, Chrome, Safari) seulement avec `--tous-appareils` (vérification complète de nuit) ou `--complet` forcé à la main ; ciblée sur la différence avec le dernier code vérifié, complète si la configuration change. Une seule à la fois sur la machine (banc). `--list` montre la sélection.
  - Un code déjà vérifié n'est jamais revérifié (registre commun à tous les worktrees). Ne pas relancer ces vérifications à la main en plus. Reste à faire soi-même : essayer la tâche dans l'app locale et les captures si l'interface change.
  - Garde `.claude/hooks/garde-processus.mjs` : jamais d'arrêt de processus par nom (`taskkill /IM`, `Stop-Process -Name`, `pkill node`…), seulement tes propres PID (`taskkill /PID <pid>`).
- Vérification rapide sans e2e (typecheck + lint + tests unitaires) : `npm run check`
- Typecheck : `npm run typecheck` · Lint : `npm run lint`
- Un fichier de test : `npx vitest run tests/unit/x.test.ts` · Suites : `npm run test:unit`, `npm run test:db` (base SQLite, fichiers en parallèle, une copie de la base par fichier)
- Captures d'une page modifiée (desktop + mobile, compte de test créé puis supprimé) :
  `CAPTURE_PATHS="fr/collection,fr/decks" npx playwright test capture --project=desktop-chrome --project=pixel`
  → `tests/e2e/screenshots/<appareil>/capture_*.png`. Chemins sans « / » initial ; `CAPTURE_SIGNED_OUT=1` pour un visiteur.
- e2e complets : `npm run test:e2e:desktop`, `npm run test:e2e:mobile` (serveur de test sur le port 3100, à côté du `next dev` sur 3000 ; dans un worktree, port propre au dossier).
- Worktree : fichiers de `.worktreeinclude` copiés. Créé par `EnterWorktree`, le hook `~/.claude/hooks/worktree-prep.mjs` y installe aussi un `node_modules` propre et lance `.claude/worktree-setup` (client Prisma, miniatures). Créé par `claude -w`, il utilise le `node_modules` du projet principal : pour modifier le schéma Prisma, `npm ci` dans le worktree d'abord (sinon le client généré écraserait celui du principal ; un hook bloque).
- Images de cartes ajoutées ou changées (`public/card-images/`) : `npm run fingerprints` (≈ 1 min) refait `public/card-fingerprints.bin`, sans quoi la page Évaluation (`/parametres/evaluation`, reconnaissance des cartes sur photo) ne les connaît pas ; `tests/unit/card-recognition.test.ts` échoue si une image y manque.
- Mutations (une garde de sécurité ou de cache est bien testée) : `npx tsx scripts/mutate-account-checks.ts`, `npx tsx scripts/mutate-cache-checks.ts history`.

## Tests : ne jamais polluer la base

Tout test, script de vérification ou essai manuel qui crée quelque chose en base (compte, carte en collection, session, partage, prix, snapshot…) doit **tout supprimer à la fin, même en cas d'échec**.

- Nettoyer dans un `finally` (ou le `.finally()` de `main()`), pas seulement en fin de chemin heureux.
- Mémoriser les ids créés et les supprimer explicitement ; supprimer un `User` suffit pour ses données liées (cascade).
- Ne jamais supprimer ni modifier des données qui n'ont pas été créées par le test. Si le test doit altérer des données existantes (prix, catalogue…), travailler sur une **copie** de `data/collection.db` (voir `tests/db/history-cache.test.ts`).
- Les comptes de test utilisent des e-mails en `@example.com`.
- Ne jamais lancer de test contre la base de production (Postgres sur Vercel) : en local `DATABASE_URL` doit pointer vers SQLite (`file:...`). Un hook bloque aussi ces commandes.

## Livraison (`/livrer`)

- Seules les branches `livraison/*` (poussées par `/livrer` au niveau `complet` : `git push origin HEAD:livraison/<sujet>`) ont une preview Vercel : les autres branches ne déploient rien (`git.deploymentEnabled` de `vercel.json`). La fusion dans `main` déploie la production, sauf si rien n'a changé côté site depuis le dernier déploiement (`ignoreCommand`).
- Niveau de livraison selon les fichiers touchés : `node scripts/livraison-niveau.mjs origin/main HEAD [--branches b]` → `aucun` (docs, tests, outils, mesures : aucun build), `leger` (code de l'app : pas de preview, contrôle en prod), `complet` (branche `feat/` qui touche le site, schéma, API, auth, données, dépendances : preview testée). Motifs en tête du script.
- Attendre le déploiement d'un commit (logs affichés si le build échoue) : `node scripts/wait-deploy.mjs [HEAD|<sha>] [--prod]` — en arrière-plan, un build dure 3 à 10 min.
- Test de fumée en lecture seule (12 pages publiques et connectées, desktop + mobile : statut, erreurs console, requêtes en échec, images cassées) : `node scripts/smoke-preview.mjs <url> [--pages /fr,/fr/cards] [--shots <dossier>]`. Production : `https://cybertpunktcg.vercel.app`.
- Les previews sont protégées (Vercel Authentication) : les scripts lisent eux-mêmes la clé `automation-bypass` (`vercel api /v9/projects/<projectId>`) et l'envoient en en-tête `x-vercel-protection-bypass`.
- La CI GitHub Actions (typecheck, lint, Vitest sur une base neuve, sans e2e) tourne de nouveau depuis décembre 2026 : un ✗ « check » sur une PR est à regarder. Elle ne remplace pas la vérification e2e (`verify --e2e`) ni le test de la preview.
- Chaque tâche finie est livrée seule, tout de suite, par `/livrer` depuis sa branche (pas de file ni d'attente entre sessions). Étapes : `docs/livraison.md`.
- Circuit `complet` : `verify --e2e` → push → test de la tâche sur la preview (le vrai site : base de prod, lecture seule) → fusion → en production, seulement `wait-deploy.mjs HEAD --prod` (« Ready ») et `smoke-preview.mjs https://cybertpunktcg.vercel.app --public-only`. Circuit `leger` : `verify --e2e` → push → fusion → `wait-deploy.mjs HEAD --prod` → fumée + test de la tâche en prod (lecture seule). Circuit `aucun` : `verify --e2e` → push → fusion, rien à attendre.
- **Les previews utilisent la base Postgres de production** : sur une preview, tests en lecture seule (compte de test `EMAIL_USER_TEST` de `.env.local`). Toute vérification qui écrit se fait en local.
- Un build de production lance `db push` sur la base de prod : un changement de schéma destructeur fait échouer le build — me demander avant de fusionner une modification de `prisma/schema.prisma`.

## Base de données

- Local : SQLite (`data/collection.db`). Production : Postgres (Prisma Postgres sur Vercel).
- `prisma/schema.prisma` reste en `postgresql` ; toujours lancer la CLI Prisma via `node scripts/prisma.mjs <commande>`, qui choisit le schéma selon `DATABASE_URL`.
- Modifier le schéma : skill `changement-schema`. Envoyer vers la prod : `/sync-prod` uniquement.

## Pièges

- Arrêter le serveur de dev avant `prisma generate` : sous Windows, le moteur Prisma reste verrouillé tant que Node tourne.
- Vitest qui échoue sur « Cannot read properties of undefined (reading 'config') » : le dossier courant est en `c:\` minuscule (deux copies de Vitest chargées). Relancer après `cd "C:/Users/phoenix/Desktop/prog/cybertpunktcg"`.
- Le set principal s'appelle « Welcome to Night City — Retail » (pas « Extension 001 »).
- Aucun prix de marché inventé : sans guide Cardmarket importé, la valeur reste vide.

# Compact instructions

Garder : la tâche en cours et son change OpenSpec, les fichiers modifiés, les commandes de vérification lancées et leur dernier résultat, les décisions que j'ai prises.
