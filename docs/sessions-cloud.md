# Sessions Claude Code depuis le téléphone et l'ordinateur

But : créer et suivre des sessions Claude Code depuis le téléphone comme depuis l'ordinateur, passer de
l'un à l'autre, et travailler en parallèle sans conflit — sans jamais toucher la base de production.

## 1. Deux façons de travailler à distance

| | Session **cloud** (claude.ai/code, app mobile) | **Remote Control** (piloter l'ordi) |
|---|---|---|
| Où tourne le code | VM Anthropic, clone GitHub du dépôt | Ton ordinateur (fichiers, base SQLite locale, e2e) |
| Ordinateur allumé ? | Non | Oui, `claude` ouvert |
| Pour quoi | Tâches courtes, relecture, code sans base locale ni e2e | Tâches qui ont besoin du local : base SQLite, e2e, captures, app lancée |
| Base de données | SQLite jetable (ci-dessous) | SQLite locale (`data/collection.db`) |

**Jamais la base de production (Postgres/Supabase) depuis une session automatisée** — règle du projet
(`CLAUDE.md`). Les previews et la prod se testent en lecture seule, pas depuis une session de dev.

## 2. Environnement cloud (une fois)

Pré-requis côté compte (à faire par toi, non automatisable) :

- Abonnement claude.ai **Pro / Max / Team** (le cloud ne marche pas avec une simple clé API).
- Connecter le dépôt `RaveO7/cybertpunktcg` à **Claude Code web** : app GitHub Claude pendant
  l'onboarding sur claude.ai/code, **ou** `/web-setup` dans le terminal. (C'est distinct de `gh`, qui ne
  sert qu'au push/PR.)

Puis, dans le sélecteur d'environnement de claude.ai/code :

- **Commande d'installation** : `bash .claude/cloud-setup.sh`
  Ce script (versionné) reproduit l'étape « base neuve » de la CI : `npm ci`, client Prisma, base SQLite
  jetable, seed des fixtures, import de prix hors ligne, types Next.
- **Variable d'environnement** : `DATABASE_URL=file:./ci.db` (base SQLite jetable, relative à `prisma/`).
  N'ajoute **aucune** URL Postgres ni secret de prod.
- **Accès réseau** : l'installation n'a besoin que du registre npm. Le seed et l'import de prix sont hors
  ligne (fixtures). Un accès sortant large n'est pas nécessaire.

Vérification dans une session cloud : `npm run check` (typecheck + lint + tests unitaires et base),
l'équivalent de la CI.

> **e2e non inclus.** Les tests Playwright demandent les navigateurs et un build
> (`npm run test:e2e:install` puis un `next build`), lourds pour une VM cloud. La vérification e2e
> (`node scripts/verify.mjs --e2e`) et les captures restent à faire en **local** (Remote Control).

## 3. Remote Control (piloter l'ordi depuis le téléphone)

- Session en cours : taper `/remote-control` (ou `/rc`), accepter « Enable Remote Control ».
- Plusieurs tâches en parallèle sans collision de fichiers : `claude remote-control --spawn worktree`
  (chaque session pilotée reçoit son propre worktree).
- Activer par défaut partout : `/config` → *Enable Remote Control for all sessions* → on.
- Depuis le téléphone : app Claude → onglet **Code** → la session (ou scan du QR affiché).
- L'ordinateur doit rester allumé/éveillé (désactive la mise en veille sur secteur).

## 4. Passer d'un appareil à l'autre

- **Ordi → téléphone** : `/remote-control` dans la session (l'historique suit).
- **Téléphone (cloud) → ordi** : `claude --teleport` (ou `/teleport`) tire la session cloud dans le
  terminal. Pré-requis : même compte, même dépôt, arbre git propre, branche poussée.
- Sens unique côté CLI : une session **locale** ne se pousse pas dans le cloud → `git push` puis
  `claude --cloud "…"`.

## 5. Parallélisme sans conflit

Règle : **une tâche = une branche = un espace isolé = une PR**, livrée seule (déjà la convention du
projet, voir `docs/livraison.md`).

- **Local** : un worktree par tâche (`claude --worktree <nom>`, ou l'automatisme déjà en place ici). Les
  fichiers non suivis utiles (`.env.local`, base SQLite) sont recopiés via `.worktreeinclude`.
- **Cloud** : chaque session a sa propre VM et son clone → aucun conflit disque. Les conflits
  n'apparaissent qu'à la fusion ; on fusionne les PR une à une.
