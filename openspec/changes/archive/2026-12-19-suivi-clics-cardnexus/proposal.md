# Proposition : suivi des clics sortants CardNexus

## Why

Les liens « Acheter » CardNexus (affiliés) viennent d'être ajoutés, mais rien ne dit s'ils servent : le tableau de bord CardNexus ne donne que les ventes, pas d'où viennent les clics. Compter les clics, par emplacement et par carte, permet de savoir quels boutons et quelles cartes amènent des acheteurs, sans renoncer à l'anonymat du suivi d'audience maison.

## What Changes

- Chaque clic sur un lien d'achat CardNexus est enregistré, anonymement, dans le suivi maison : bouton « Acheter » de la fiche carte, lien CardNexus d'une ligne d'impression, « Acheter les cartes manquantes » d'un deck, lien CardNexus de la liste de souhaits.
- Un clic contient seulement : date, emplacement, carte concernée (nom public, sauf pour le deck), langue, type d'appareil, pays et empreinte du jour (même mécanisme que les pages vues). Mêmes exclusions (robots, administrateurs), même limite de débit, même conservation de 90 jours.
- Nouvelle table `OutboundClick` (ajout seul dans `prisma/schema.prisma`, non destructif).
- `/admin/statistiques` gagne un bloc « Clics CardNexus » : clics et visiteurs de la période comparés à la précédente, courbe par jour, classement par emplacement, 10 cartes les plus cliquées.
- La politique de confidentialité (5 langues) mentionne ce comptage.

Hors périmètre : liens eBay, Cardmarket, Leboncoin, Vinted ; ventes et commissions réelles (non disponibles) ; taux de clic rapporté aux vues ; filtres d'audience appliqués aux clics ; clic droit « ouvrir dans un nouvel onglet » (non détectable sans suivre la page de destination).

## Capabilities

### New Capabilities
- `site/outbound-clicks` : mesure anonyme des clics vers les sites marchands partenaires (emplacements, contenu d'un clic, exclusions, abus, conservation).

### Modified Capabilities
- `admin/statistics` : nouveau bloc « Clics CardNexus » sur la page des statistiques.

## Impact

- Base : modèle `OutboundClick` (Postgres et SQLite), purgé par le cron quotidien avec les pages vues.
- API : `POST /api/stats/outbound` (nouvelle) ; `GET /api/admin/statistics` renvoie un bloc `outboundClicks` en plus.
- Interface : `card-page.tsx`, `CardPrintingsTable.tsx`, `BuyMissingButton.tsx`, `WishlistScreen.tsx` (attributs de mesure), `SiteShell.tsx` (écouteur), bloc d'administration, textes `adminStats` et `legal` dans les 5 langues.
