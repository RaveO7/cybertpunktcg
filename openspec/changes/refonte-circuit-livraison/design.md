# Design

## Context

Circuit actuel (observé le 2026-12-15/16) :
- `scripts/verify.mjs` : niveau ciblé (fin de tâche, e2e Chrome + Pixel) et `--full` (avant push, e2e 4 appareils puis 2 depuis #218). Tampon de réussite par dossier (`<git-dir>/verify-stamp.json`), verrou par dossier (code 3).
- Hooks projet : `verify-on-stop.mjs` (Stop, 3 essais), `verify-before-push.mjs` (relance `verify --full`, coupé à 45 min).
- Playwright : `workers: 1`, `next dev` compilé à la demande, une base SQLite partagée, `retries: 0`. 150 tests × 4 appareils ≈ 23 min machine calme, bien plus sous charge.
- `~/.claude/scripts/train-livraison.mjs` : file + trains dans `<git-common-dir>/claude-train`, conducteur « muet » après 8 min sans battement → le train suivant part quand même ; aucun contrôle de qui pousse ou fusionne.
- `~/.claude/scripts/ranger-worktrees.mjs` (lancé par `worktree-prep` à chaque `EnterWorktree`) supprime tout worktree non verrouillé dont le contenu est dans `origin/main` — y compris un worktree neuf (vu ce jour).

Incidents mesurés : 4 vérifications complètes perdues (délais dépassés, disque plein, port 3624 occupé, traces effacées par une vérification concurrente), 3 trains simultanés, 3 tâches fusionnées hors train pendant qu'un train les portait, file non vidée (« 4 autres tâches prêtes » déjà livrées).

Machine : 20 cœurs, 34 Go. Seul ce projet utilise le train.

## Goals / Non-Goals

**Goals :** une vérification lourde à la fois ; chaque code vérifié une seule fois par niveau ; push et fusion seulement par le train vérifié ; train ≤ 15 min de vérification sur 4 appareils (machine calme) ; aucun blocage par un test instable sans le signaler ; règles lisibles en une page.

**Non-Goals :** CI distante (GitHub Actions bloquée), changement de Vercel ou des niveaux `aucun/leger/complet`, tests du site eux-mêmes (hors marquage série et correction des tests rendus instables par le parallélisme).

## Decisions

### D1. Deux niveaux, nommés `rapide` et `train`
`verify.mjs` garde un seul point d'entrée : sans option = `rapide` (typecheck, lint des fichiers touchés, `vitest related`), `--train` = typecheck, lint complet, Vitest complet, build e2e, puis e2e ciblés sur 4 appareils. `--full` disparaît (plus aucun appelant après la refonte). Sélection des specs e2e inchangée (motifs + alias de `verify.mjs`).
*Alternative écartée* : garder les e2e ciblés en fin de tâche (choix de l'utilisateur : une seule fois, sur le train).

### D2. Banc machine : file de tickets dans le dossier temporaire du système
`scripts/banc.mjs` (module importé par `verify.mjs`) : tickets `os.tmpdir()/claude-banc/<horodatage>-<pid>.json` ({ pid, dossier, niveau, depuis }). Le plus ancien ticket dont le pid vit détient le banc ; les tickets de pid mort sont supprimés au passage. Attente par sondage (2 s) avec affichage de la position. Libération au `exit` et sur SIGINT/SIGTERM. Seul le niveau `train` (et toute commande e2e lancée par `verify`) prend un ticket ; le niveau `rapide` reste libre (léger, et il ne doit pas attendre un train de 15 min).
*Alternative écartée* : verrou par dossier (actuel) — n'empêche pas deux dossiers de saturer la machine.

### D3. Registre des réussites commun au dépôt
`<git-common-dir>/claude-verify/registre.json` : `{ [arbre]: { rapide?: date, train?: date } }`, élagué au-delà de 500 entrées. Empreinte = arbre git de l'état courant (index temporaire, comme aujourd'hui). Écrit seulement si l'empreinte n'a pas changé pendant la vérification. Le tampon par dossier et le verrou code 3 disparaissent (remplacés par D2 + D3).

### D4. Garde de livraison (remplace `verify-before-push.mjs`)
Hook PreToolUse `garde-livraison.mjs`, sans aucune vérification lancée :
- `git push` (hors suppression) : refusé si la branche n'est pas `brancheTrain` du train en cours (lu dans `<git-common-dir>/claude-train`), ou si `git rev-parse HEAD^{tree}` (et arbre de travail propre) n'a pas `train` au registre.
- `gh pr merge <n>` : refusé si `<n>` n'est pas la PR du train en cours, si `--match-head-commit` manque, ou si l'arbre de ce commit n'a pas `train` au registre.
Message de refus : la commande à lancer. Réponse < 2 s.

### D5. e2e rapides : build de production + workers parallèles en mode train
`playwright.config.ts` lit `E2E_MODE` :
- `train` : `webServer` = `next build` (dossier `.next-e2e-build`) puis `next start` sur le port du dossier ; `workers` = `E2E_WORKERS` (défaut 4) ; `retries: 1` ; reporter `list` + `json` (fichier dans `test-results/`). Le build se lance pendant typecheck/lint/Vitest (étapes en parallèle), pas après.
- sinon (captures, essais) : comportement actuel (`next dev`, 1 worker, 0 relance).
Données isolées : chaque test a déjà son compte ; la base SQLite passe en WAL avec `busy_timeout` côté serveur de test et côté fixtures. Les specs qui touchent un état partagé (catalogue, réglages globaux, compteurs) sont marquées `@serie` et regroupées dans un projet Playwright exécuté après les autres avec un seul worker (dépendance de projet) — liste établie en lançant la suite en parallèle et en corrigeant/isolant ce qui casse.
Vérification de l'API à faire avec `lecteur-doc` sur la version installée : `workers` par projet, statut `flaky` du reporter JSON, `retry` et rapport des relances dans Vitest.

### D6. Tests instables
En mode train : Playwright `retries: 1` (statut `flaky` dans le JSON), Vitest `--retry=1` (tests repassés détectés dans le rapport JSON). `verify` fusionne les deux listes dans `<git-common-dir>/claude-verify/instables.json` ({ test, fichier, occurrences, dernier }) et les affiche en fin de vérification. `T rapport` (train) les reprend dans le rapport de livraison. Un test sort de la liste à la main (`node scripts/verify.mjs --instable-corrige "<test>"`) quand sa correction est livrée.

### D7. Train unique, conducteur identifié par sa session
Le script du train passe dans le projet (`scripts/train.mjs`, règles pures dans `scripts/train-regles.mjs`) : versionné, testé et livré avec la garde et `verify`, qui lisent le même état. L'ancien `~/.claude/scripts/train-livraison.mjs` est retiré à la migration (seul ce projet l'utilisait). État dans `<git-common-dir>/claude-train` (inchangé) ; `TRAIN_DOSSIER` pour un état d'essai.
- `monter` refuse de créer un second train : s'il existe un train non terminal dont le conducteur vit, la session est « passagère » et s'arrête (pas d'attente). Plus de notion de « muet » ni de battement.
- Conducteur vivant = pid de la session Claude Code ancêtre du processus qui a fait `monter` (remontée des processus parents jusqu'à l'exécutable de Claude Code ; Windows via `Get-CimInstance Win32_Process`), stocké dans le train. Mort → `monter` d'une autre session devient conductrice du même train (`reprendre`), qui continue depuis `etat` (assemblé → revérifier si l'arbre n'est pas au registre ; pr → reprendre preview ; production → contrôle prod).
- Fin de train (`termine`) : `T suivant` renvoie la file restante ; non vide → le même conducteur enchaîne `monter --tout`.
- États : `assemble → verifie → pr → preview (complet) → fusionne → production → termine`, ou `echec`. Les commandes `attendre-depart`, `attendre`, `fermer`, `descendre`, `executer`-battement disparaissent (`executer` reste comme simple lanceur si utile).

### D8. Attribution du wagon fautif, sans rejeu
`T attribuer --train <id> --echecs <rapport>` : pour chaque test en échec, les wagons candidats sont ceux dont les fichiers modifiés sélectionnent ce test (spec e2e choisie par les chemins et alias de `verify.mjs`, fichier Vitest lié par `vitest related`, ou fichier de test modifié par le wagon). Un seul candidat → fautif, sans rejeu. Plusieurs ou aucun → rejeu des seuls tests concernés sur `origin/main` + chaque candidat (tous les wagons si aucun), via `verify --train --seulement` ; aucun ne reproduit → `echec` « interaction entre wagons » et question à l'utilisateur. La sélection est extraite de `verify.mjs` dans un module partagé (`scripts/selection-tests.mjs`) pour que la vérification et l'attribution utilisent exactement la même correspondance. Conflit de fusion à l'assemblage : mise de côté avec la liste des fichiers (inchangé).

### D9. File juste
`nettoyer` retire une entrée dont le contenu est déjà dans `origin/main` (même test que `fullyDelivered` de `ranger-worktrees.mjs`, extrait dans un module partagé `~/.claude/scripts/git-livre.mjs`), plus seulement par sha.

### D10. Rangement sûr
`ranger-worktrees.mjs` ne supprime pas : un worktree verrouillé par une session vivante ; un worktree dont `HEAD` n'a aucun commit propre (`HEAD` = base sur `origin/main`) ; un worktree de moins de 24 h. `worktree-prep.mjs` verrouille le worktree où entre la session (« claude session pid N »), y compris quand il est entré par `path`.

### D11. Copie de travail prête
`verify` compare l'empreinte de `prisma/schema.prisma` à `data/.schema-applique` ; si elle diffère et que `DATABASE_URL` est SQLite : `node scripts/prisma.mjs db push` (génère aussi le client), puis note l'empreinte. Jamais sur une base distante (garde existante `guard-local-db`).

### D12. Documentation
`docs/livraison.md` (une page) : schéma des états, qui fait quoi, durées attendues, que faire à chaque échec. Skills `livrer` et `commit-pr`, section « Livraison » du `CLAUDE.md` projet et section Git du `CLAUDE.md` global réduites à des renvois + les règles non négociables.

### D13. Éjection sans attente et revérification ciblée
- Après `T attribuer`, le ou les fautifs sont mis de côté (`statut: "de-cote"`, `echecs: [tests]`) ; le train est reconstruit sans eux, revérifié de façon ciblée (tests sélectionnés par les fichiers des fautifs retirés) et livré. Ensuite, le conducteur reprend lui-même chaque fautif dans son worktree (ou en recrée un depuis la branche si la session est fermée) : correction, revérification ciblée, `pret`, train suivant. Correction qui dépend d'un choix produit → question à l'utilisateur, le wagon reste de côté.
- Le registre (D3) garde, pour chaque arbre vérifié `train`, la liste des tests en échec connus (vide si réussite) et, pour chaque wagon, ses derniers échecs. `verify --train` cherche la **base vérifiée la plus proche** : l'arbre du dernier train vérifié (ou de `main` vérifié) dont la branche courante descend ; si la différence ne touche pas la configuration (`package*.json`, `tsconfig`, configs de build/test, `prisma/`), il lance le niveau *train ciblé* = typecheck complet + lint, Vitest liés et e2e sélectionnés d'après les fichiers de la différence (4 appareils) + tests en échec connus ; sinon le niveau *train* complet. Le résultat est inscrit au registre comme `train` pour l'arbre courant (la garde D4 l'accepte).
- `main` lui-même est inscrit `train` à chaque fusion d'un train vérifié, ce qui sert de base aux trains suivants.
*Alternative écartée* : tout relancer après chaque correction (lent) ; ne relancer que les tests en échec sans regarder la différence (laisserait passer une régression introduite par la correction).

## Risks / Trade-offs

- [Revérification ciblée : une régression hors des fichiers de la différence non couverte par la sélection e2e] → la sélection par chemins est la même qu'aujourd'hui en fin de tâche ; typecheck toujours complet ; une configuration touchée force le complet ; la vérification complète repasse au moins une fois par jour sur `main` (premier train du jour en complet).

- [Parallélisme e2e → nouvelles instabilités (SQLite verrouillée, état partagé)] → WAL + busy_timeout, marquage `@serie`, mesure de la suite à 4 workers trois fois avant de valider ; repli `E2E_WORKERS=1` documenté.
- [Build de production ≠ dev : un test dépendant du mode dev] → repéré à la première exécution, corrigé dans le test.
- [Pas d'e2e en fin de tâche : un bug d'interface vu seulement au train] → le wagon est isolé et éjecté automatiquement (D8), les autres partent ; captures manuelles toujours exigées en fin de tâche d'interface.
- [Détection du processus de la session sous Windows] → si l'ancêtre Claude Code est introuvable, repli : pid du processus parent direct de longue durée + avertissement ; testé à l'implémentation.
- [Garde trop stricte bloquant un cas légitime (branche de secours)] → suppression de branche toujours permise ; contournement explicite seulement sur demande de l'utilisateur (variable `LIVRAISON_FORCER=1` refusée par défaut, documentée).
- [Instables qui s'accumulent] → liste affichée à chaque livraison et par la skill `point`.

## Migration Plan

1. Livrer la refonte par le circuit actuel (dernière fois), sur un train seul, file vide.
2. Les trains non terminaux existants sont annulés par `nettoyer` au premier passage de la nouvelle version (format d'état incompatible).
3. Repli : revert de la PR (projet) + restauration des fichiers `~/.claude` depuis la copie faite avant modification (scratchpad + commit du dépôt `~/.claude` s'il est versionné).

## Notes de vérification (versions installées)

- Playwright 1.64.1 : `projects[].workers` plafonne un projet (la limite globale s'applique au total) ; pour qu'un projet attende les autres : `dependencies`. `describe.configure({ mode: 'serial' })` n'empêche pas les autres fichiers de tourner. Reporter JSON : `suites[].specs[].tests[].status` ∈ `expected | unexpected | flaky | skipped` ; fichier via `['json', { outputFile }]` ou `PLAYWRIGHT_JSON_OUTPUT_FILE`. `webServer.command` est une commande shell mais son `timeout` couvre aussi le build : le build se fait avant, dans `verify`, et `webServer` ne lance que `next start`.
- Vitest 4.1.11 : `--retry=1` ; le reporter JSON ne dit pas qu'un test a réussi après relance → reporter maison (`onTestCaseResult` + `testCase.diagnostic().flaky`) qui écrit les instables dans un fichier. `vitest related <fichiers> --run` et `--reporter` multiples disponibles.
- Mesure de référence (2026-12-16, machine calme) : e2e ciblés du train, 150 tests × 4 appareils, 1 worker, `next dev` : **23,2 min** (typecheck 72 s, lint 123 s, Vitest 282 s avant).
- Mesure du nouveau mode (2026-12-17) : suite **complète** (432 tests, 4 appareils), build de production, 4 workers : **15,5 min** (build à part, ~4 min, en parallèle des étapes rapides). Premier passage : 24,2 min et 16 échecs, dus à des tests liés au mode dev (scripts `/_vercel/*`, squelette de Paramètres retiré en #98, onglet « Deck N » sans Legends depuis #202) et à deux tests minutés passés en `@serie`. `E2E_WORKERS` reste à 4. Une seule exécution complète mesurée (plus la relance des échecs corrigés), pas trois : les revérifications ciblées des trains suivants donneront les mesures suivantes.

## Open Questions

- Nombre de workers optimal (4 par défaut) : fixé après mesure (3 exécutions, médiane).
