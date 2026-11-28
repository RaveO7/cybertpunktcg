# Tasks

## 1. Données

- [x] 1.1 Ajouter `OfficialStore` et `OfficialEvent` à `prisma/schema.prisma` (skill `changement-schema`), générer le client, appliquer sur la base SQLite locale ; vérifié par `node scripts/prisma.mjs validate` et `db push` local sans perte
- [x] 1.2 Ajouter `leaflet.markercluster` 1.5.3 et ses types ; vérifié par `npm ls leaflet.markercluster`

## 2. Import officiel

- [x] 2.1 `src/lib/official-events/source.ts` : schémas Zod des réponses boutiques et événements, lecture avec délai et User-Agent générique ; test unitaire sur des réponses simulées (valide, champ manquant, erreur réseau)
- [x] 2.2 `src/lib/official-events/mapping.ts` : logique pure (événements retenus, statut, devise par pays, URL hors melee.gg, garde des 50 %, boutiques à créer/modifier/supprimer) ; tests unitaires couvrant chaque scénario de `official-import`
- [x] 2.3 `src/lib/official-events/import.ts` : orchestration et écriture (lecture parallèle limitée, échecs par boutique conservés, transaction) ; test `tests/db` avec source simulée : import initial, tournoi retiré, boutique en échec conservée, réponse tronquée sans effet, nettoyage en `finally`
- [x] 2.4 Route `/api/cron/import-official-events` (secret, `JobStatus`, `maxDuration` 300) et entrée `vercel.json` ; test unitaire : 401 sans secret, succès/échec enregistrés
- [x] 2.5 Script `scripts/import-official-events.ts` ; vérifié en le lançant sur la base locale (≈ 4 800 boutiques importées, comptes affichés)

## 3. Recherche mixte

- [x] 3.1 `directory.ts` : entrées discriminées par source, filtre `source`, filtres non vérifiables, fusion triée par date avec `count`, recherche par point, prix inconnu exclu des filtres de prix ; tests `tests/db` (fusion et ordre, rayon, filtres masquants, page 2) avec nettoyage
- [x] 3.2 Vue carte en lieux (≤ 3 entrées, total, ≤ 5 000 lieux) ; test `tests/db`
- [x] 3.3 Schémas Zod de requête (`source`) et de réponse (`entries`, `places`, date de mise à jour), route `/api/tournaments/public`, facettes de pays incluant les boutiques officielles ; typecheck et test unitaire des schémas

## 4. Interface

- [x] 4.1 `OfficialTournamentCard` (badge Officiel, lien Melee nouvel onglet, prix non communiqué, format traduit, limite de joueurs) ; lien Melee vérifié en base (`tests/db/official-directory.test.ts`) et dans le HTML rendu par l'app locale (`target="_blank"`, `rel="noopener noreferrer"`)
- [x] 4.2 `PublicDirectory` : filtre de source, « Voir plus » (accumulation, remise à zéro au changement de filtre, `page` retiré de l'URL), mention de la source et date de mise à jour ; pages fusionnées testées en base, « Voir plus » essayé dans l'app locale (+50 entrées) sur desktop et mobile
- [x] 4.3 `MapView` : grappes `leaflet.markercluster`, popups des lieux (3 tournois + « N autres »), liens externes pour les officiels ; capture desktop + mobile de la vue carte
- [x] 4.4 Traductions fr, en, de, es, it de tous les nouveaux textes ; vérifié par le test de cohérence des messages i18n
- [x] 4.5 Captures desktop + mobile de `fr/tournois/publics` (liste, carte) et de l'accueil visiteur, regardées

## 5. Intégration

- [x] 5.1 `npm run verify` vert (hook) et essai local : recherche autour de Paris 25 km, filtre officiels, Voir plus, carte monde

## Workflow follow-up

- Relecture (`relecteur`), archive du change, commit, accord de l'utilisateur sur le schéma avant la fusion, puis lancement manuel du premier import en production.
