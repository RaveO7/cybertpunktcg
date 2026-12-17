# Proposal

## Why

Livrer une petite tâche prend des heures alors que le code n'est presque jamais en cause : les mêmes vérifications tournent plusieurs fois en même temps (hook de fin de tâche de chaque session, hook avant push de chaque train, relances), saturent la machine (délais dépassés, disque plein, port occupé, traces effacées) et bloquent tout ; plusieurs trains partent en parallèle (un conducteur « muet » au bout de 8 min est doublé) et des sessions fusionnent hors du train ; le hook avant push coupe à 45 min une vérification qui en dure plus ; un test instable bloque toute la file ; le rangement automatique supprime même un worktree tout neuf. Le circuit doit devenir simple, compréhensible, rapide, et ne laisser passer aucune régression.

## What Changes

- **Deux niveaux de vérification seulement** : *rapide* en fin de tâche (typecheck, lint des fichiers touchés, tests Vitest liés, sans e2e) et *train* sur la branche assemblée (typecheck, lint et Vitest complets, e2e ciblés sur les 4 appareils). **BREAKING** : plus d'e2e en fin de tâche.
- **Banc de vérification unique par machine** : une vérification *train* (et toute exécution e2e) prend un jeton machine ; une seconde attend son tour au lieu de tourner en parallèle ; sa position et sa durée estimée sont affichées.
- **Résultat mémorisé par empreinte du code, pour toutes les copies de travail** : un code déjà vérifié à un niveau n'est jamais revérifié à ce niveau, quel que soit le dossier.
- **Hook avant push instantané** : il ne lance plus rien ; il refuse le push si l'empreinte exacte n'a pas réussi la vérification *train*, ou si la branche n'est pas celle du train en cours. **BREAKING** : seul le train pousse.
- **e2e rapides et parallèles** : serveur de test compilé une fois (build de production), plusieurs navigateurs en parallèle avec données isolées ; les tests qui ne peuvent pas être parallèles sont marqués et passent en série.
- **Tests instables** : en vérification *train*, un test en échec est relancé une fois ; s'il passe, la livraison continue et le test est inscrit dans une liste « instables » affichée à chaque livraison ; deux échecs bloquent.
- **Un seul train à la fois, conduit automatiquement** : une tâche prête entre dans la file ; s'il n'y a pas de train, la session qui livre devient conductrice et embarque toute la file ; sinon elle s'arrête. À la fin d'un train, le conducteur repart avec ce qui est arrivé entre-temps. Un conducteur disparu est détecté par son processus (pas par un délai) et son train repris. **BREAKING** : plus de départ en parallèle ni de fusion hors train.
- **Wagon fautif isolé** : si la vérification du train échoue, le ou les wagons responsables sont identifiés en rejouant les tests en échec sur chaque wagon seul, éjectés, et le train repart sans eux.
- **File toujours juste** : une tâche dont le contenu est déjà dans `main` sort de la file, quelle que soit la façon dont elle y est arrivée.
- **Rangement sûr** : un worktree n'est jamais supprimé s'il est ouvert par une session, s'il vient d'être créé, ou s'il n'a encore aucun commit à lui.
- **Copie de travail à jour** : la base SQLite locale et le client Prisma suivent le schéma avant chaque vérification.
- **Documentation unique et courte** du circuit (schéma des états, qui fait quoi, quoi faire en cas d'échec), skills `livrer` et `commit-pr` et CLAUDE.md réécrits en conséquence.

## Capabilities

### New Capabilities
- `livraison`: circuit qui mène une tâche finie jusqu'à la production — niveaux de vérification, banc unique, mémoire des résultats, garde du push, train unique et sa conduite, tests instables, éjection d'un wagon, file, rangement des worktrees.

### Modified Capabilities

## Impact

- Projet : `scripts/verify.mjs` (niveaux, banc, empreinte partagée, relance des instables), `.claude/hooks/garde-livraison.mjs` (garde instantanée, remplace `verify-before-push.mjs`), `scripts/train.mjs` (train unique, conducteur par processus, attribution des échecs, nettoyage de la file ; remplace `~/.claude/scripts/train-livraison.mjs`), `.claude/hooks/verify-on-stop.mjs` (niveau rapide), `playwright.config.ts` (build de production, workers parallèles, relance en mode train), specs e2e non parallélisables (marquées série), `.claude/worktree-setup`, `CLAUDE.md`, nouvelle doc `docs/livraison.md`.
- Hors projet (`~/.claude`, utilisé seulement par ce projet) : `scripts/train-livraison.mjs` (retiré), `scripts/ranger-worktrees.mjs` et `hooks/worktree-prep.mjs` (rangement sûr, verrou de session), skills `livrer` et `commit-pr`, section Git du `CLAUDE.md` global.
- Aucun changement du site ni de la base de production ; Vercel et ses niveaux (`aucun`, `leger`, `complet`) inchangés.
