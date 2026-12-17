# Spec Delta

## Purpose
Mener une tâche finie jusqu'à la production par un circuit unique, rapide et sans régression : vérifications à deux niveaux faites une seule fois, un seul train à la fois, et une garde qui ne laisse partir que du code vérifié.

## ADDED Requirements

### Requirement: Deux niveaux de vérification
La vérification MUST exister en deux niveaux. Le niveau *rapide*, lancé à la fin d'une tâche, MUST couvrir le typecheck, le lint des fichiers modifiés depuis `main` et les tests Vitest liés à ces fichiers, sans aucun test e2e. Le niveau *train*, lancé sur la branche assemblée d'un train, MUST couvrir le typecheck, le lint complet, tous les tests Vitest et les tests e2e choisis d'après les fichiers modifiés, sur les quatre appareils (iPhone, Pixel, Chrome desktop, Safari desktop).

#### Scenario: Fin de tâche sans e2e
- **WHEN** une session termine une tâche qui modifie un composant d'interface
- **THEN** la vérification rapide lance typecheck, lint et Vitest liés, et aucun navigateur

#### Scenario: Train sur quatre appareils
- **WHEN** le conducteur vérifie un train dont un wagon modifie la page des decks
- **THEN** les e2e des decks tournent sur iPhone, Pixel, Chrome desktop et Safari desktop

### Requirement: Banc de vérification unique par machine
Une seule vérification *train* (ou exécution e2e) MUST tourner à la fois sur la machine, tous dépôts et dossiers confondus. Une demande qui arrive pendant qu'une autre tourne MUST attendre son tour sans échouer, et MUST afficher sa position et ce qui tourne. Le jeton MUST être libéré à la fin, même en cas d'échec ou d'arrêt du processus ; un jeton dont le processus est mort MUST être repris.

#### Scenario: Deux vérifications train
- **WHEN** une vérification train démarre alors qu'une autre tourne
- **THEN** elle attend, affiche « en attente du banc (1 devant) », puis démarre quand la première se termine

#### Scenario: Processus tué
- **WHEN** le processus qui détient le banc est tué
- **THEN** la demande suivante reprend le banc sans intervention

### Requirement: Résultat mémorisé par empreinte du code
Une vérification réussie MUST être mémorisée par l'empreinte exacte du code vérifié (fichiers suivis et non suivis non ignorés) et par niveau, dans un registre commun à toutes les copies de travail du dépôt. Un code dont l'empreinte a déjà réussi un niveau MUST être accepté à ce niveau sans rien relancer, quel que soit le dossier. Une réussite *train* MUST valoir aussi pour le niveau *rapide*. Une vérification dont le code a changé pendant son exécution MUST NOT être mémorisée.

#### Scenario: Même code dans un autre dossier
- **WHEN** la branche du train, déjà vérifiée dans le dossier du conducteur, est vérifiée depuis un autre worktree sans changement
- **THEN** la vérification répond « déjà vérifié » immédiatement

### Requirement: Garde du push
Un push vers le dépôt distant MUST être refusé, sans lancer de vérification, si l'empreinte exacte du code poussé n'a pas réussi le niveau *train*, ou si la branche poussée n'est pas la branche du train en cours. Le refus MUST dire la commande à lancer. La suppression d'une branche distante MUST rester permise. La garde MUST répondre en quelques secondes.

#### Scenario: Push d'une branche de tâche
- **WHEN** une session pousse sa branche `fix/…` hors train
- **THEN** le push est refusé avec « seul le train pousse : lancer /livrer »

#### Scenario: Train vérifié
- **WHEN** le conducteur pousse la branche du train dont l'empreinte a réussi le niveau train
- **THEN** le push part sans attente

#### Scenario: Train modifié après vérification
- **WHEN** le conducteur fusionne `main` dans la branche du train après sa vérification
- **THEN** le push est refusé tant que la nouvelle empreinte n'a pas réussi le niveau train

### Requirement: Tests instables
En vérification *train*, un test e2e ou Vitest en échec MUST être relancé une seule fois. S'il réussit à la relance, la vérification MUST réussir et le test MUST être inscrit dans la liste des tests instables (nom, fichier, nombre d'occurrences, dernière date). S'il échoue de nouveau, la vérification MUST échouer. La liste MUST être affichée dans le rapport de chaque livraison tant qu'elle n'est pas vide. Le niveau *rapide* MUST NOT relancer les tests.

#### Scenario: Échec puis réussite
- **WHEN** un test e2e échoue puis passe à la relance pendant la vérification d'un train
- **THEN** le train continue et le rapport de livraison liste ce test comme instable

#### Scenario: Deux échecs
- **WHEN** un test échoue à l'exécution et à la relance
- **THEN** la vérification du train échoue

### Requirement: Un seul train à la fois
Il MUST y avoir au plus un train en cours par dépôt. Une tâche marquée prête MUST entrer dans la file. Une session qui livre MUST devenir conductrice s'il n'y a pas de train en cours, et embarquer toute la file ; s'il y en a un dont le conducteur est vivant, elle MUST s'arrêter sans attendre, sa tâche étant prise par ce train ou le suivant. À la fin d'un train, le conducteur MUST repartir avec les tâches arrivées entre-temps, jusqu'à ce que la file soit vide.

#### Scenario: Deux sessions livrent en même temps
- **WHEN** deux sessions lancent la livraison à quelques secondes d'intervalle
- **THEN** la première conduit un train qui embarque les deux tâches, la seconde s'arrête

#### Scenario: Tâche arrivée pendant un train
- **WHEN** une tâche devient prête pendant que le train précédent est en preview
- **THEN** elle n'entre pas dans ce train et part dans le suivant, conduit par la même session dès la fin du premier

### Requirement: Conducteur disparu
Un conducteur MUST être considéré disparu seulement quand sa session n'existe plus, jamais au bout d'un délai. Son train MUST alors pouvoir être repris par une autre session depuis son dernier état.

#### Scenario: Conducteur fermé
- **WHEN** la session conductrice est fermée pendant la vérification
- **THEN** la prochaine session qui livre reprend le train là où il en était

#### Scenario: Conducteur lent mais vivant
- **WHEN** la vérification du train dure 20 minutes
- **THEN** aucun autre train ne part pendant ce temps

### Requirement: Fusion seulement par le train
La fusion d'une pull request dans `main` MUST être refusée si elle ne vient pas du train en cours, et la PR fusionnée MUST être celle dont le dernier commit est celui qui a réussi la vérification *train*. Si `main` a bougé depuis la vérification, la branche du train MUST être remise à jour et revérifiée avant la fusion.

#### Scenario: Fusion hors train
- **WHEN** une session tente de fusionner la PR de sa propre branche
- **THEN** la commande est refusée avec le rappel du circuit

### Requirement: Wagon fautif éjecté
Un test en échec au train MUST être attribué, sans rejeu, au wagon dont les fichiers le sélectionnent. Seul un test attribué à plusieurs wagons ou à aucun MUST être rejoué, sur les seuls candidats. Les fautifs MUST être mis de côté avec leurs tests en échec (ou leurs fichiers en conflit de fusion) et le train MUST livrer les autres sans attendre.

#### Scenario: Fautif connu sans rejeu
- **WHEN** un test des decks échoue et que seul le wagon B touche les decks
- **THEN** B est mis de côté sans aucun rejeu et les autres wagons partent

#### Scenario: Attribution ambiguë
- **WHEN** un test échoue et qu'aucun wagon ne le sélectionne
- **THEN** il est rejoué sur chaque wagon candidat ; si aucun ne le reproduit seul, le train s'arrête en échec « interaction entre wagons » et l'utilisateur est prévenu

### Requirement: Retour sur les wagons fautifs
Après la livraison des autres wagons, le conducteur MUST reprendre lui-même chaque wagon mis de côté : corriger, revérifier de façon ciblée, puis l'embarquer dans le train suivant. Une correction qui dépend d'un choix produit non tranché MUST être posée en question à l'utilisateur, le wagon restant de côté.

#### Scenario: Correction par le conducteur
- **WHEN** le train a livré A et mis B de côté pour un test des decks en échec
- **THEN** le conducteur corrige B, relance seulement les tests ciblés, puis livre B dans le train suivant

### Requirement: Revérification ciblée
Quand le code à vérifier au niveau *train* ne diffère d'un code déjà vérifié à ce niveau que par des fichiers hors configuration, la vérification MUST se limiter au typecheck complet, au lint, aux Vitest et aux e2e (quatre appareils) choisis d'après les fichiers de la différence, plus les tests en échec connus de ce code ou de ce wagon. Une différence qui touche la configuration (dépendances, build, tests, schéma) MUST déclencher la vérification *train* complète.

#### Scenario: Correction d'un wagon éjecté
- **WHEN** le wagon B est corrigé par un commit qui ne touche que `DeckEditor.tsx`
- **THEN** sa revérification lance le typecheck, le lint de ce fichier, les Vitest liés, les e2e des decks et le test qui avait échoué, sans relancer le reste de la suite

#### Scenario: Train sans le wagon éjecté
- **WHEN** le train A+B, vérifié sauf les tests cassés par B, est reconstruit avec A seul
- **THEN** seuls les tests choisis d'après les fichiers de B sont relancés

#### Scenario: Dépendance modifiée
- **WHEN** la différence avec le dernier code vérifié touche `package.json`
- **THEN** la vérification train complète est lancée

### Requirement: File juste
Une tâche dont tout le contenu est déjà présent dans `main` (fusion, squash ou train) MUST sortir de la file automatiquement. Une tâche modifiée après avoir été marquée prête MUST être signalée et ne pas être embarquée tant qu'elle n'est pas de nouveau marquée prête.

#### Scenario: Tâche déjà livrée autrement
- **WHEN** le contenu d'une tâche de la file est déjà dans `main`
- **THEN** elle n'apparaît plus dans la file au prochain passage

### Requirement: Rangement sûr des worktrees
Le rangement automatique MUST NOT supprimer un worktree ouvert par une session vivante, créé depuis moins de 24 heures, ou dont la branche n'a encore aucun commit propre. Il MUST supprimer les worktrees livrés sans session ouverte.

#### Scenario: Worktree neuf
- **WHEN** une session crée un worktree sur `origin/main` puis y entre
- **THEN** le rangement ne le supprime pas

### Requirement: Copie de travail prête
Avant une vérification, la base SQLite locale et le client Prisma de la copie de travail MUST être alignés sur le schéma du code vérifié, sans jamais toucher à une base distante.

#### Scenario: Schéma ajouté par un autre wagon
- **WHEN** le train embarque une tâche qui ajoute des tables
- **THEN** la base locale du dossier du train reçoit ces tables avant les tests

### Requirement: Circuit documenté
Le circuit MUST être décrit dans un document unique et court du projet : étapes et états, qui fait quoi, durées attendues, et quoi faire à chaque échec. Les consignes des skills et des CLAUDE.md MUST y renvoyer sans le contredire.

#### Scenario: Comprendre un blocage
- **WHEN** l'utilisateur demande pourquoi sa tâche n'est pas partie
- **THEN** l'état du train et le document suffisent à dire où elle en est et ce qui manque
