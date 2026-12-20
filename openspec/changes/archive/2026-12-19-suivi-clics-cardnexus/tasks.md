# Tâches

## 1. Base

- [x] 1.1 Ajouter le modèle `OutboundClick` à `prisma/schema.prisma` et `prisma/schema.sqlite.prisma` (skill `changement-schema`), `db push` sur la base locale ; vérifié par `node scripts/prisma.mjs validate` et le client généré (typecheck).

## 2. Enregistrement et purge

- [x] 2.1 `recordOutboundClick` dans `src/lib/audience/outbound-clicks.ts` (sel et empreinte partagés avec `page-views.ts`) et purge à 90 jours dans `purgeAudience` ; test `tests/db/audience.test.ts` (empreinte du jour, purge des clics anciens, nettoyage en `finally`).
- [x] 2.2 Schéma Zod `outboundClickSchema` (union discriminée deck / emplacements de carte) ; test unitaire des cas valides et refusés.
- [x] 2.3 Route `POST /api/stats/outbound` (interrupteur, limite par IP, robots, administrateurs, carte inconnue → 400) ; test `tests/db/stats-outbound-route.test.ts` sur le modèle de `stats-view-route.test.ts`.

## 3. Mesure côté navigateur

- [x] 3.1 `OutboundClickTracker` (écouteur `click` + `auxclick` sur `[data-buy-placement]`, `sendBeacon` immédiat) monté dans `SiteShell` ; test unitaire de l'extraction de la mesure depuis l'élément cliqué.
- [x] 3.2 Attributs `data-buy-placement` / `data-buy-card` sur le bouton de la fiche carte, les lignes d'impression, les deux variantes de `BuyMissingButton` et le lien CardNexus de la liste de souhaits ; vérifié dans l'app locale (requête `/api/stats/outbound` envoyée pour chaque emplacement, ligne en base).

## 4. Statistiques d'administration

- [x] 4.1 `outboundClickStats(period)` dans `src/lib/admin-stats/outbound-clicks.ts`, branché dans `adminStatistics` et `adminStatisticsSchema` ; test `tests/db` (totaux, courbe à zéro, emplacements, top cartes avec nom, comparaison à la période précédente).
- [x] 4.2 Bloc `OutboundClicksBlock` sous Audience (toute la largeur), état « aucun clic » ; textes `adminStats` dans les 5 langues ; captures desktop + mobile de `fr/admin/statistiques`.

## 5. Confidentialité

- [x] 5.1 Politique de confidentialité : comptage des clics d'achat et conservation 90 jours, dans les 5 langues (`legal.json`) ; vérifié par le test de parité des messages et une lecture de `/fr/confidentialite`.

## Suite du circuit

- Relecture (`relecteur`), archivage du change, commit, accord pour la modification du schéma Prisma avant fusion, livraison.
