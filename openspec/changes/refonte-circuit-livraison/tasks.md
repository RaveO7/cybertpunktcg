# Tasks

## 1. Préparation

- [x] 1.1 Copier les fichiers `~/.claude` touchés (train, ranger, worktree-prep, skills livrer/commit-pr, CLAUDE.md global) dans le scratchpad pour le repli — vérifié : fichiers présents
- [x] 1.2 `lecteur-doc` sur les versions installées : workers par projet et statut `flaky` du reporter JSON (Playwright), `retry` et rapport des relances (Vitest) — vérifié : note ajoutée à design.md
- [x] 1.3 Mesure de référence : suite e2e train actuelle (4 appareils, 1 worker) chronométrée sur machine calme — vérifié : durée notée dans design.md

## 2. Banc et registre (projet)

- [x] 2.1 `scripts/banc.mjs` : tickets, détenteur = plus ancien ticket vivant, reprise des tickets morts, libération sur exit/SIGINT, affichage de la position — vérifié : `tests/unit/banc.test.ts` (ordre, pid mort repris, libération)
- [x] 2.2 Registre des réussites commun (`<git-common-dir>/claude-verify/registre.json`), élagage, écriture seulement si l'empreinte n'a pas changé — vérifié : test unitaire du registre
- [x] 2.3 `verify.mjs` : niveaux `rapide` / `--train`, retrait du tampon par dossier et du verrou code 3, `--seulement` (specs / tests donnés), étapes rapides + build e2e en parallèle puis e2e — vérifié : `--list` et `--list --train`, test unitaire de la sélection
- [ ] 2.4 Copie de travail prête : `db push` local quand l'empreinte du schéma change (SQLite seulement) — vérifié : test unitaire de la décision + essai dans un worktree au schéma modifié

## 3. e2e parallèles (projet)

- [x] 3.1 `playwright.config.ts` mode `train` : build de production + `next start`, `E2E_WORKERS` (défaut 4), `retries: 1`, reporter JSON — vérifié : `E2E_MODE=train npx playwright test --list`
- [x] 3.2 SQLite en WAL + `busy_timeout` pour le serveur de test et les fixtures — vérifié : suite e2e à 4 workers sans « database is locked »
- [x] 3.3 Lancer la suite complète à 4 workers, isoler ou marquer `@serie` (projet exécuté après, 1 worker) chaque spec qui casse en parallèle, corriger les tests dépendants du mode dev — vérifié : 3 exécutions vertes de suite
- [x] 3.4 Mesure : suite train 4 appareils, 3 exécutions, médiane ; choisir `E2E_WORKERS` — vérifié : durée ≤ 15 min notée dans design.md

## 4. Tests instables (projet)

- [ ] 4.1 Vitest `--retry=1` en mode train + lecture du rapport JSON ; Playwright statut `flaky` — vérifié : test unitaire de l'extraction sur des rapports d'exemple
- [ ] 4.2 `instables.json` (ajout, compteur, `--instable-corrige`) et affichage en fin de vérification — vérifié : test unitaire + test volontairement instable sur une branche jetable

## 5. Garde de livraison (projet)

- [x] 5.1 `.claude/hooks/garde-livraison.mjs` : push seulement de la branche du train en cours avec arbre `train` au registre ; suppression permise ; `gh pr merge` seulement la PR du train avec `--match-head-commit` vérifié — vérifié : `tests/unit/garde-livraison.test.ts` (push tâche refusé, train vérifié accepté, train modifié refusé, merge hors train refusé, suppression permise)
- [x] 5.2 Brancher la garde dans `.claude/settings.json` à la place de `verify-before-push.mjs` (supprimé), `verify-on-stop.mjs` en niveau rapide — vérifié : push d'essai refusé en < 2 s

## 6. Train (`~/.claude/scripts`)

- [ ] 6.1 Module partagé `git-livre.mjs` (contenu déjà dans `origin/main`) utilisé par `nettoyer` et `ranger-worktrees` — vérifié : essai sur une branche squashée
- [x] 6.2 Pid de la session Claude Code ancêtre (Windows + repli), stocké au `monter` ; train unique ; passager qui s'arrête ; reprise d'un train dont le conducteur est mort ; suppression de « muet », battement, `attendre-depart`, `attendre`, `fermer`, `descendre` — vérifié : scénario scripté à deux processus (premier conducteur, second passager ; premier tué → second reprend)
- [ ] 6.3 États `assemble → verifie → pr → preview → fusionne → production → termine | echec`, `T suivant` (file restante), `T rapport` (tâches, niveau, durées, instables) — vérifié : `T etat` sur un train d'essai
- [ ] 6.4 Extraire la sélection des tests de `verify.mjs` dans `scripts/selection-tests.mjs` ; `T attribuer` : fautif déduit sans rejeu, rejeu des seuls candidats si ambigu, « interaction entre wagons » sinon — vérifié : tests unitaires de l'attribution (un candidat, plusieurs, aucun) + train d'essai A+B où B casse un test jetable : B mis de côté sans rejeu
- [ ] 6.5 Fautifs mis de côté, le reste livré après revérification ciblée ; puis le conducteur reprend chaque fautif (corrige, revérifie, train suivant) ; skill `livrer` décrit cette boucle — vérifié : même train d'essai, A livré, B corrigé puis livré dans le train suivant
- [ ] 6.6 Revérification ciblée : base vérifiée la plus proche, différence hors configuration → typecheck + lint/Vitest/e2e de la différence + échecs connus ; configuration touchée ou premier train du jour → complet ; `main` inscrit au registre à chaque fusion — vérifié : tests unitaires de la décision (différence simple, `package.json`, échecs connus) + essai : correction d'un fichier → seuls ses tests relancés
- [ ] 6.7 Format d'état incompatible : `nettoyer` annule les anciens trains non terminaux — vérifié : essai sur une copie de l'état actuel

## 7. Rangement (`~/.claude`)

- [ ] 7.1 `ranger-worktrees.mjs` : ne supprime ni un worktree sans commit propre, ni un worktree de moins de 24 h, ni une session vivante — vérifié : essai (worktree neuf conservé, worktree livré ancien supprimé)
- [ ] 7.2 `worktree-prep.mjs` : verrouille le worktree entré (par `name` ou `path`) avec le pid de la session — vérifié : `git worktree list --porcelain` après EnterWorktree

## 8. Documentation et consignes

- [x] 8.1 `docs/livraison.md` : états, qui fait quoi, durées, que faire à chaque échec — vérifié : relu contre la spec
- [ ] 8.2 Skills `livrer` et `commit-pr` réécrites (boucle du conducteur, passager qui s'arrête, isolement, rapport), section « Livraison » et « Commandes de vérification » du CLAUDE.md projet, section Git du CLAUDE.md global — vérifié : aucune mention restante de `--full`, « muet », `attendre-depart`, `verify-before-push` (`grep`)
- [ ] 8.3 Skill `point` : afficher la liste des tests instables — vérifié : lecture de la skill

## 9. Validation de bout en bout

- [ ] 9.1 Deux sessions simulées livrent en même temps (deux tâches jetables `aucun`) : un seul train, les deux tâches dedans — vérifié : état du train et PR
- [ ] 9.2 Vérification train complète chronométrée sur la branche de la refonte — vérifié : durée et résultat notés
- [ ] 9.3 `openspec validate refonte-circuit-livraison` — vérifié : sortie « valid »

## Workflow follow-up

- Relecture (`relecteur`), archive (`opsx:archive`), commit, livraison par le circuit actuel (train seul), puis premier train sur le nouveau circuit.
