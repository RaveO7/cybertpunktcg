# Circuit de livraison

Une tâche finie va en production par **un seul chemin** : file → train → vérification train → PR → (preview) → fusion → production. Un seul train roule à la fois ; seul le train pousse et fusionne ; chaque code n'est vérifié qu'une fois par niveau.

## Les deux vérifications

| Niveau | Quand | Ce qui tourne | Durée visée |
|---|---|---|---|
| **rapide** | fin de tâche (hook de fin de tâche, tout seul) | typecheck, lint des fichiers modifiés depuis `main`, Vitest liés — **aucun e2e** | quelques minutes |
| **train** | sur la branche assemblée, par le conducteur : `node scripts/verify.mjs --train` | typecheck, lint, Vitest, e2e choisis d'après les fichiers, **4 appareils** (iPhone, Pixel, Chrome, Safari) en parallèle sur un build de production | ≤ 15 min complet, moins en ciblé |

- **Banc unique** : une seule vérification train (ou exécution e2e) à la fois sur la machine. Une seconde attend son tour (« en attente du banc : 1 devant … »).
- **Mémoire** : un code (empreinte = arbre git) qui a réussi un niveau n'est jamais revérifié à ce niveau, quel que soit le dossier (`<git-common-dir>/claude-verify/registre.json`).
- **Ciblé ou complet** : si le code ne diffère d'un code déjà vérifié train que par des fichiers hors configuration, seule la différence est vérifiée (typecheck complet, lint/Vitest/e2e de ces fichiers, échecs connus). Complet si la différence touche dépendances, build, tests ou schéma, et pour le premier train de chaque jour.
- **Vérification de nuit** : une tâche planifiée Windows lance chaque jour à 6 h `node scripts/verification-nuit.mjs` : fetch de `origin/main`, worktree dédié `.claude/worktrees/verif-nuit` (détaché sur `origin/main`, verrouillé ; `npm ci` seulement si `package-lock.json` a changé, base SQLite copiée du dossier principal si absente), puis `verify.mjs --train --nuit` (tout : typecheck, lint, Vitest, **tous** les e2e) qui inscrit le résultat « complet » au registre : le premier train du jour est alors ciblé. Rien à faire si une vérification complète a déjà eu lieu ce jour (`--force` pour passer outre) ; attend le banc comme toute vérification. Refuse toute base qui ne commence pas par `file:`. `--dry-run` affiche les étapes sans rien lancer. Journal : `%TEMP%\verification-nuit\<date>.log`. Installer : `powershell -ExecutionPolicy Bypass -File scripts\installer-verification-nuit.ps1` ; désinstaller : même commande avec `-Desinstaller`.
- **Tests instables** : au niveau train, un test en échec est relancé une fois. Passé à la relance → la livraison continue et il est inscrit dans `instables.json` (affiché à chaque livraison, à corriger ; une fois corrigé : `node scripts/verify.mjs --instable-corrige "<nom>"`). Deux échecs → la vérification échoue.
- **Copie de travail** : la base SQLite locale et le client Prisma suivent le schéma avant chaque vérification (jamais une base distante).

## Qui fait quoi

```
session (tâche finie)            conducteur (une seule session à la fois)
─────────────────────            ─────────────────────────────────────────────────────────────
commit                           monter ─ train = toute la file prête
vérif rapide (hook)              assembler ─ branche livraison/<id> (complet) ou rapide/<id>
train pret --contexte --test     verify --train ─┬─ vert → PR → preview (complet) → fusion → prod
/livrer ─┬─ pas de train → conduit               └─ rouge → attribuer → fautifs mis de côté
         └─ train en cours → s'arrête                       → réassembler sans eux → verify (ciblé) → livrer
                                 suivant ─ file non vide → nouveau train ; fautifs → les corriger, pret, train suivant
```

- **Session** : finit sa tâche, la marque prête (`node scripts/train.mjs pret --contexte "…" --test "…"`), lance `/livrer`. S'il y a déjà un train conduit par une session ouverte, elle **s'arrête** : sa tâche part avec le train suivant, conduit par le même conducteur.
- **Conducteur** : la session qui a lancé `/livrer` sans train en cours. Il embarque **toute la file prête**, vérifie, teste chaque tâche (preview ou production), fusionne, puis repart tant que la file n'est pas vide. Il reprend lui-même les wagons mis de côté.
- **Conducteur disparu** : seulement quand sa session est fermée (processus `claude` mort), jamais au bout d'un délai. La prochaine session qui lance `/livrer` reprend le train à son dernier état.

## États d'un train

`assemble → verifie → pr → preview (niveau complet) → fusionne → production → termine`, ou `echec` / `annule`.
`node scripts/train.mjs etat` montre le train en cours et la file ; `rapport --train <id>` le résumé (durées, mis de côté, instables).

## Garde (hook `garde-livraison.mjs`, instantané)

- `git push` : seulement la branche du train en cours, et seulement si son commit a réussi la vérification train. Sinon refus avec la commande à lancer. Suppression d'une branche distante : permise.
- `gh pr merge` : seulement la PR du train en cours, avec `--match-head-commit <sha vérifié>`.
- Si `main` a bougé : fusionner `origin/main` dans la branche du train, relancer `verify --train` (ciblé : seule la différence), repousser.

## Quand ça échoue

| Situation | Que faire |
|---|---|
| Vérification rapide rouge en fin de tâche | corriger dans la tâche (le hook relance, 3 essais) |
| Vérification train rouge | `train attribuer --train <id>` : chaque test en échec est attribué au wagon dont les fichiers le sélectionnent (rejeu seulement si ambigu). Fautifs mis de côté, `assembler` sans eux, `verify --train` (ciblé), livrer ; puis corriger chaque fautif, `pret`, train suivant |
| Aucun wagon seul ne reproduit l'échec | interaction entre wagons : train en `echec`, l'utilisateur décide |
| Conflit de fusion à l'assemblage | wagon mis de côté avec ses fichiers en conflit ; le reprendre après la livraison (rebase sur `main`) |
| Push refusé par la garde | lire le message : pas la branche du train (passer par `/livrer`) ou code non vérifié (`verify --train`) |
| « en attente du banc » | une autre vérification lourde tourne sur la machine : attendre, rien à faire |
| Build de preview ou de production en échec | logs (`node scripts/wait-deploy.mjs`), correction dans la tâche fautive ; la production précédente reste en ligne |
| Test instable signalé | le corriger dans une tâche à part, puis `--instable-corrige` |

## Niveaux Vercel (inchangés)

`node scripts/livraison-niveau.mjs` : `aucun` (outils, docs, tests : fusion sans build), `leger` (app : fusion, contrôle en production), `complet` (fonctionnalité, schéma, API, auth, données, dépendances : preview testée avant fusion). Détails dans la section « Livraison » du `CLAUDE.md`.
