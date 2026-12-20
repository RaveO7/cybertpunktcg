# Design

## Context

Le suivi maison (`PageView`) existe : `PageViewTracker` envoie un `sendBeacon` vers `POST /api/stats/view`, qui filtre (interrupteur `AUDIENCE_TRACKING`, limite par IP, robots, administrateurs) puis `recordPageView` calcule l'empreinte avec le sel du jour (`StatsSalt`). `purgeAudience` (cron quotidien) efface au-delà de 90 jours. `/admin/statistiques` lit `adminStatistics()` (un calcul par bloc) via `GET /api/admin/statistics`, validé côté client par `adminStatisticsSchema`.

Liens CardNexus : `card-page.tsx` et `CardPrintingsTable.tsx` sont des composants serveur ; `BuyMissingButton.tsx` (lien panier ou bouton de repli) et `WishlistScreen.tsx` (liste `marketplaceLinks`, dont CardNexus) sont client.

## Goals / Non-Goals

**Goals:** compter les clics CardNexus des 4 emplacements, anonymement et avec les mêmes garanties que les pages vues ; les présenter dans un bloc à part de `/admin/statistiques`.

**Non-Goals:** autres sites marchands, ventes réelles, taux de clic, filtres d'audience sur les clics, clic droit « ouvrir dans un nouvel onglet ».

## Decisions

- **Table dédiée `OutboundClick`** (`id`, `createdAt`, `day`, `placement`, `card` nullable = slug public, `locale`, `device`, `country`, `visitorHash`, index `createdAt` et `day`). Mettre les clics dans `PageView` aurait faussé vues et classements d'audience. Ajout seul : aucun risque pour `db push` en production. Les deux schémas (`schema.prisma`, `schema.sqlite.prisma`) via la skill `changement-schema`.
- **Marquage par attributs, un seul écouteur** : chaque lien ou bouton d'achat porte `data-buy-placement` (`card` | `printing` | `deck` | `wishlist`) et, sauf deck, `data-buy-card` (slug). Un composant client `OutboundClickTracker`, monté dans `SiteShell` à côté de `PageViewTracker`, écoute `click` et `auxclick` (bouton du milieu) sur `document` et envoie la mesure pour l'élément `[data-buy-placement]` le plus proche. Les composants serveur restent serveur (pas d'îlot client par bouton) ; le clavier (Entrée) déclenche `click`. Rejeté : un composant `<OutboundLink>` client par lien (plus de JS hydraté sur les fiches publiques, et les deux variantes du bouton deck à doubler).
- **Envoi immédiat** par `navigator.sendBeacon("/api/stats/outbound", …)` (pas `whenIdle` : le clic doit partir même si l'onglet perd le focus). Échec silencieux, comme les pages vues.
- **Réception `POST /api/stats/outbound`** calquée sur `/api/stats/view` : même interrupteur, limite propre (`outbound-click`, 60 par 10 min), robots et administrateurs ignorés (204), schéma Zod `outboundClickSchema` (union discriminée : `deck` sans carte, autres emplacements avec carte), carte vérifiée dans le catalogue en cache (`loadCatalogCached`) → 400 si inconnue.
- **Empreinte et sel partagés** : `recordOutboundClick` dans `src/lib/audience/outbound-clicks.ts` réutilise `dailySalt` et `visitorHash` (exportés de `page-views.ts`) ; `purgeAudience` efface aussi les clics de plus de 90 jours dans la même transaction.
- **Statistiques** : `outboundClickStats(period)` dans `src/lib/admin-stats/outbound-clicks.ts` (clics et visiteurs courant/précédent, courbe par jour, emplacements, top 10 cartes) ; le nom des cartes est résolu côté serveur depuis le catalogue (slug inconnu, carte retirée : le slug est affiché). Bloc `OutboundClicksBlock` (nouveau fichier) avec `StatBlock`, `TrendChart`, `RankList`, sur toute la largeur sous Audience.

## Risks / Trade-offs

- Bloqueurs de publicité qui coupent `/api/stats/*` → clics sous-comptés (même limite que l'audience).
- Clic droit puis « ouvrir dans un nouvel onglet » non compté : accepté.
- Un slug de carte peut changer si le catalogue est renommé : les anciens clics gardent l'ancien slug (affiché tel quel).
