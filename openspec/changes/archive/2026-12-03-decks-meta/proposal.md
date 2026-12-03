# Proposition : decks méta

## Pourquoi

Les joueurs veulent savoir quels decks gagnent en ce moment et ce qu'il leur manque pour les monter. Le site cyberpunk-tcg-sim.online publie chaque semaine un top 10 et le top 8 de ses tournois (parties jouées sur simulateur) ; l'application peut les rassembler, les dédoublonner et les comparer à la collection de l'utilisateur.

## Ce qui change

- Import quotidien (cron Vercel, et script lancé à la main par l'utilisateur) des rapports `/meta/weekly-meta-AAAA-wNN` (top 10 hebdo), `/meta/<tournoi>` (top 8) et de saison classée (top 10) de cyberpunk-tcg-sim.online, sous l'identité honnête de l'application (`CyberpunkTCG/1.0`, autorisée par `User-agent: *` du robots.txt). Aucun contournement de blocage : un refus du site fait échouer l'import proprement.
- Historique complet conservé, mais un même deck (liste de cartes identique) n'est stocké qu'une fois, avec ses apparitions (événement, classement, date) : « joué X fois ».
- Aucun pseudo de joueur lu ni stocké : seulement l'archétype (les 3 Legends), le classement, la date et le lien vers la page source.
- Nouvel onglet « Méta » dans Decks (`/decks/meta`), ouvert aux visiteurs : decks les plus récents dans les tops et les plus joués en premier ; connecté, barre de complétion et grisé (proportionnel à la part manquante) selon sa collection ; bouton « Copier dans mes decks ».
- Barre de complétion et grisé ajoutés aux decks de l'utilisateur dans la liste « Mes decks ».
- Nouvelles tables Prisma (événements, decks, cartes, apparitions) : **modification de `prisma/schema.prisma`**, accord demandé avant la fusion.

## Capacités

### Nouvelles capacités
- `decks/meta` : import, dédoublonnage, affichage public et copie des decks méta.

### Capacités modifiées
- `decks/completion` : la liste des decks montre une barre de complétion et un grisé, en plus de « complet / N manquantes ».

## Impact

- `prisma/schema.prisma` (4 modèles), `vercel.json` (cron), `src/lib/meta-decks/` (source, analyse, import, lecture), `src/app/api/cron/import-meta-decks/`, `scripts/import-meta-decks.ts`, page `src/app/[locale]/decks/meta/`, `src/components/decks/` (onglets, liste méta, barre de complétion), i18n `decks` (5 langues), tests unitaires (analyse sur pages enregistrées) et `tests/db` (import).
- Hors périmètre : autres sources (ExBurst interdit par ses CGU, melee.gg bloqué), regroupement de decks « presque identiques », statistiques de taux de victoire, Puppeteer (inutile : listes présentes dans le HTML), indexation de la page Méta par les moteurs de recherche.
