---
name: entrainer-ia
description: Entraîne l'IA forte du simulateur — étape 1 Monte-Carlo sans réseau, puis étape 2 réseaux politique/valeur par auto-jeu (PyTorch sur le GPU) — et livre ce qui est adopté (plus de 55 % contre l'IA en place). À utiliser pour « entraîne l'IA », « améliore l'IA forte », « relance l'auto-jeu », « reprends l'entraînement ». Argument optionnel : le mode (`rapide`, `normal`, `long`) ou l'étape (`mcts`, `reseau`).
---

Options : $ARGUMENTS

Seule question permise : le **mode** de l'étape 2, s'il n'est pas dans les options. Sinon, tout se fait sans me redemander.

## 0. Ce qui existe

- IA rapide : `simulateur/src/poids-appris.json` (entraînée par `npm run sim -- apprendre`, autre sujet).
- IA forte en place : `simulateur/src/ia-forte.json` (réglages Monte-Carlo, réseau éventuel `reseau/modele.json`, taux d'adoption). Absente : pas d'IA forte, tout est joué par l'IA rapide.
- Une IA n'est adoptée que si elle bat l'IA en place à plus de 55 %. Sinon elle est écrite en candidate (`ia-forte-candidate.json`, `reseau/modele-candidat.json`, ignorés par Git) et rien ne change.
- Place choisie par le perdant d'une partie de Bo3 : `simulateur/src/premier-joueur.json` (part des parties gagnées par le premier joueur entre les decks méta, IA rapide). Après une nouvelle IA rapide adoptée (`apprendre`), la remesurer : `npm run sim -- premier-joueur` (≈ 2 min), et livrer le fichier avec l'IA.
- Comparer deux IA sans rien adopter : `npm run sim -- duel --a <ia> --b <ia> --parties 200`, avec `rapide`, `forte`, `candidate` ou `mcts:<simulations>[:<T>]`.

Tout se lance **depuis le dossier `simulateur/` du dossier principal du projet**, en arrière-plan (le venv PyTorch y vit dans `.venv/`, et l'état de l'auto-jeu dans `data/ia-entrainement/`). Le simulateur est séparé du site : ses données viennent de la base de production en lecture seule (`simulateur/.env`).

## 1. Étape 1 : Monte-Carlo sans réseau (≈ 15 min)

Seulement si `ia-forte.json` est absent, ou si je le demande :

```
npm run sim -- entrainer --etape mcts [--simulations 50] [--parties 2000]
```

Affiche le taux contre l'IA en place (forte s'il y en a une, sinon rapide) et le fichier écrit.

## 2. Étape 2 : réseaux par auto-jeu

1. **Mode** (outil de questions, recommandation en premier) : **normal** (recommandé, ≈ 4 h, 12 itérations) ; **rapide** (≈ 1 h, 3 itérations, pour voir si ça progresse) ; **long** (≈ 12 h, 30 itérations). `entrainer --etape reseau` sans `--mode` affiche la table à jour.
2. **PyTorch** : `simulateur/.venv/Scripts/python -c "import torch;print(torch.cuda.is_available())"`. Venv absent : le créer avec les commandes en tête de `simulateur/src/reseau/requirements.txt` (torch CUDA 12.8 pour la RTX, ~3 Go, dans le dossier du projet et ignoré par Git). `False` : l'entraînement tourne sur le processeur, plus lentement ; le dire.
3. Lancer :
   ```
   npm run sim -- entrainer --etape reseau --mode <mode> [--parties 2000]
   ```
   Chaque itération : matchs Bo3 d'auto-jeu de l'IA forte (exploration : température, bruit de Dirichlet), entraînement PyTorch sur les 4 dernières itérations, puis le nouveau réseau ne devient le meilleur que s'il bat le meilleur courant à plus de 55 %. À la fin, le meilleur réseau affronte l'IA en place sur `--parties` matchs (2000 par défaut, comme l'exige l'adoption).
4. **Reprise** : l'état est écrit après chaque itération (`data/ia-entrainement/etat.json`). Une commande interrompue (veille, arrêt) se relance à l'identique et reprend après la dernière itération terminée ; une itération à moitié faite est refaite. Pour repartir de zéro (après un changement de l'encodage ou du jeu de cartes, sinon erreur de dimensions), supprimer `simulateur/data/ia-entrainement/`.

## 3. Livraison de ce qui est adopté

Rien d'adopté : le dire avec les taux, rien à livrer.

Adopté (`ia-forte.json`, et `reseau/modele.json` à l'étape 2) : ces fichiers ont été écrits dans `simulateur/src/` du dossier principal. Créer un worktree `chore/ia-forte-<date>` depuis `origin/main`, y copier les fichiers adoptés (mêmes chemins), puis remettre le dossier principal dans son état (`git status` y doit redevenir celui d'avant). Commit `chore: IA forte adoptée (<taux> % contre l'IA <rapide|forte>)`, puis `/livrer` (niveau `aucun` : outils hors ligne, aucun build).

## 4. Compte rendu

Deux phrases : taux de chaque itération acceptée ou refusée et taux final contre l'IA en place ; ce qui est livré. Puis les lignes « État : » et « À décider : ».
