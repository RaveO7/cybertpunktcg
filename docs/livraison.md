# Circuit de livraison

Une tâche finie part seule en production, depuis sa branche : vérification e2e → push → PR → (preview) → fusion → production. Pas de file ni d'attente entre sessions : chaque session livre sa tâche dès qu'elle est finie (skill `/livrer`). Chaque code n'est vérifié qu'une fois par niveau.

## Les deux vérifications

| Niveau | Quand | Ce qui tourne | Durée visée |
|---|---|---|---|
| **rapide** | fin de tâche (hook de fin de tâche, tout seul) | typecheck, lint des fichiers modifiés depuis `main`, Vitest liés — **aucun e2e** | quelques minutes |
| **e2e** | avant le push, par `/livrer` : `node scripts/verify.mjs --e2e` | typecheck, lint, Vitest, e2e choisis d'après les fichiers, **2 appareils** (desktop-chrome, pixel ; les 4 avec `--tous-appareils`) en parallèle sur un build de production | ≤ 15 min complet, moins en ciblé |

- **Banc unique** : une seule vérification e2e à la fois sur la machine. Une seconde attend son tour (« en attente du banc : 1 devant … »). Les vérifications rapides ont leur propre banc à 2 places (Vitest limité à 4 processus), et toutes tournent en priorité basse pour laisser l'éditeur et le navigateur fluides.
- **Ne jamais tuer par nom** : le hook `garde-processus.mjs` (règles : `scripts/garde-processus.mjs`) refuse `taskkill /IM`, `/FI`, `Stop-Process -Name`, `Get-Process … | Stop-Process`, `pkill`, `killall`, `kill $(pgrep …)`, WMI, et l'arrêt d'un PID qui tient le banc pour un autre dossier. Seuls ses propres PID : `taskkill /PID <pid>`, `Stop-Process -Id <pid>`, `kill <pid>`.
- **Mémoire** : un code (empreinte = arbre git) qui a réussi un niveau n'est jamais revérifié à ce niveau, quel que soit le dossier (`<git-common-dir>/claude-verify/registre.json`).
- **Ciblé ou complet** : si le code ne diffère d'un code déjà vérifié e2e que par des fichiers hors configuration, seule la différence est vérifiée (typecheck complet, lint/Vitest/e2e de ces fichiers). Complet si la différence touche dépendances, build, tests ou schéma, ou sans base vérifiée (la vérification complète de nuit remplace l'ancienne règle « première du jour »). `--complet` force le complet, `--list` montre la sélection. Exception : un changement **purement additif** de `prisma/schema.prisma` (nouveau modèle, champ optionnel ou avec défaut, index ; ni suppression, ni renommage, ni changement de type, ni unicité sur un champ existant) reste ciblé mais ajoute toute la suite Vitest du projet `db` (`scripts/schema-additif.mjs`) ; `prisma/seed.ts` ou tout autre changement du schéma garde le complet.
- **Caches** : typecheck incrémental (`tsc --incremental`, tsbuildinfo) et lint (`eslint --cache --cache-strategy content`) réutilisent un cache commun `<git-common-dir>/claude-verify/{tsc-<clé>.tsbuildinfo,eslint-<clé>.cache}`, restauré avant l'étape et sauvé après sa réussite. Clé = empreinte du lockfile + `tsconfig.json` (anciennes clés purgées). Copie de travail : `.next/verify-*`.
- **Cache de build** : le sous-dossier `cache` du build e2e (`.next-e2e-prod/cache`, cache Turbopack) est restauré avant le build puis resauvegardé s'il réussit, dans `<git-common-dir>/claude-build-cache/<clé>/` (`scripts/cache-build.mjs`), commun à tous les worktrees. La clé change avec Next, `package-lock.json`, Node et la plateforme (ancien cache supprimé) ; au-delà de 2 Go il est jeté. Une erreur de copie est journalisée et le build repart à froid, sans faire échouer la vérification.
- **Reprise** : chaque étape réussie (typecheck, lint, Vitest) et chaque couple spec × appareil e2e est noté au fil de l'eau dans `<git-common-dir>/claude-verify/reprise.json`, pour cet arbre. Si la vérification est interrompue (session fermée, processus tué), la relance sur le même code saute ce qui a réussi (« ✓ typecheck déjà réussi à 22:07, sauté ») et ne rejoue que le reste : pour les e2e, les couples spec × appareil non terminés (un lancement des appareils parallèles restants, puis un par appareil « -serie », jamais en même temps ; le build, lui, repart du cache de build). Une entrée ne sert que si son empreinte (arbre git, lockfile, étape et commande exacte) est identique et si elle a moins de 24 h ; sinon tout est rejoué. `--sans-reprise` ignore et efface ces résultats. Le code n'est inscrit « vérifié » au registre qu'à la fin d'une vérification dont toutes les étapes ont réellement réussi (sautées : réussies sur ce même code) ; la reprise est alors effacée. Si une autre vérification du même code aboutit pendant l'attente du banc, la suivante s'arrête (« déjà vérifié »). `--list` montre ce qui serait sauté. Limite : une étape qui échoue ou est tuée en cours n'est pas notée.
- **Appareils** : vérifications ordinaires (ciblé **et** complet choisi tout seul) = `desktop-chrome` et `pixel`, affichés dans la sortie (« appareils : … »). Les 4 (`iphone`, `pixel`, `desktop-chrome`, `desktop-safari`) : `node scripts/verify.mjs --e2e --tous-appareils` (vérification complète de nuit, impose le mode complet), ou `--complet` forcé à la main. Le registre note les appareils joués (`appareils`) : un code vérifié sur 2 appareils ne dispense pas d'une vérification `--tous-appareils`. Entrée sans liste (ancienne) = 4 appareils. Verify transmet la liste à Playwright (`E2E_APPAREILS`), qui ne déclare alors que ces projets.
- **Tests instables** : au niveau e2e, un test en échec est relancé une fois. Passé à la relance → la vérification réussit et il est inscrit dans `instables.json` (affiché à chaque vérification e2e, à corriger ; une fois corrigé : `node scripts/verify.mjs --instable-corrige "<nom>"`). Deux échecs → la vérification échoue.
- **Vérification de nuit** : une tâche planifiée Windows lance chaque jour à 6 h `node scripts/verification-nuit.mjs` : fetch de `origin/main`, worktree dédié `.claude/worktrees/verif-nuit` (détaché sur `origin/main`, verrouillé ; `npm ci` seulement si `package-lock.json` a changé, base SQLite copiée du dossier principal si absente), puis `verify.mjs --nuit` (tout : typecheck, lint, Vitest, **tous** les e2e sur les 4 appareils) qui inscrit le résultat « complet » au registre : la première vérification e2e du jour est alors ciblée. Rien à faire si une vérification complète a déjà eu lieu ce jour (`--force` pour passer outre) ; attend le banc comme toute vérification. Refuse toute base qui ne commence pas par `file:`. `--dry-run` affiche les étapes sans rien lancer. Journal : `%TEMP%\verification-nuit\<date>.log`. Installer : `powershell -ExecutionPolicy Bypass -File scripts\installer-verification-nuit.ps1` ; désinstaller : même commande avec `-Desinstaller`.
- **Copie de travail** : la base SQLite locale et le client Prisma suivent le schéma avant chaque vérification (jamais une base distante).

## Livrer une tâche (`/livrer`)

1. Tâche commitée sur sa branche (jamais `main`), vérification rapide verte.
2. `git fetch origin` ; branche en retard → `git merge origin/main` (pas de rebase : jamais de force push).
3. `node scripts/verify.mjs --e2e` (en arrière-plan).
4. Niveau : `node scripts/livraison-niveau.mjs origin/main HEAD --branches <branche>`. Push : `complet` → `git push -u origin HEAD:livraison/<sujet>` (seules les branches `livraison/*` ont une preview) ; sinon `git push -u origin HEAD`. Puis `gh pr create`.
5. `complet` : `node scripts/wait-deploy.mjs HEAD`, tester la tâche sur la preview (lecture seule : base de prod).
6. `gh pr merge <n> --squash --delete-branch --match-head-commit <sha>`.
7. Production : niveau `aucun` → rien ; sinon `node scripts/wait-deploy.mjs HEAD --prod` puis `node scripts/smoke-preview.mjs https://cybertpunktcg.vercel.app --public-only` ; niveau `leger` → tester aussi la tâche en production.

## Quand ça échoue

| Situation | Que faire |
|---|---|
| Vérification rapide rouge en fin de tâche | corriger dans la tâche (le hook relance, 3 essais) |
| Vérification e2e rouge | corriger dans la tâche, commit, relancer `verify --e2e` (ciblé : seule la différence) |
| Fusion refusée (`main` a bougé, conflit) | `git merge origin/main`, résoudre, `verify --e2e`, repousser, refusionner |
| « en attente du banc » | une autre vérification lourde tourne sur la machine : attendre, rien à faire |
| Build de preview ou de production en échec | logs (`node scripts/wait-deploy.mjs`), correction dans la tâche ; la production précédente reste en ligne |
| Test instable signalé | le corriger dans une tâche à part, puis `--instable-corrige` |

## Niveaux Vercel

`node scripts/livraison-niveau.mjs` : `aucun` (outils, docs, tests : fusion sans build), `leger` (app : fusion, contrôle en production), `complet` (fonctionnalité, schéma, API, auth, données, dépendances : preview testée avant fusion). Détails dans la section « Livraison » du `CLAUDE.md`.
