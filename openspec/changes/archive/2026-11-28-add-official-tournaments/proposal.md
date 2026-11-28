# Proposal

## Why

L'annuaire `/tournois/publics` ne montre que les tournois créés sur notre site, alors que la plupart des tournois réels sont publiés par les boutiques sur Melee et affichés sur le localisateur officiel (cyberpunktcg.com/stores). Ce localisateur est peu pratique : il faut saisir une adresse exacte, puis ouvrir chaque boutique une par une pour voir ses tournois. Notre annuaire sait déjà chercher par ville et par rayon, et afficher une carte. Il lui manque seulement ces données.

## What Changes

- Import quotidien (tâche planifiée) des boutiques officielles et de leurs tournois à venir depuis l'API qui alimente cyberpunktcg.com (netdeck.gg, source Melee). Environ 4 800 boutiques et 7 000 tournois ouverts dans le monde.
- L'annuaire mélange les tournois du site et les tournois officiels. Les mêmes filtres s'appliquent : pays, ville + rayon, géolocalisation, période, prix et inscriptions ouvertes.
- Badge « Officiel » sur les tournois officiels. Un clic ouvre la page d'inscription Melee dans un nouvel onglet ; il n'y a pas de fiche chez nous.
- Nouveau filtre de source : tous / site / officiels.
- Les filtres que les données officielles ne permettent pas de vérifier masquent les tournois officiels : format boutique/compétitif, Bo1/Bo3, région, ville du menu, boutique, places restantes.
- La liste se charge par blocs avec un bouton « Voir plus », qui remplace la pagination.
- La carte montre tous les lieux, avec un repère par boutique, regroupés en grappes quand on dézoome. La limite de 500 tournois est supprimée.
- La source des données officielles est mentionnée, avec la date de la dernière mise à jour.

## Capabilities

### New Capabilities
- `tournaments/official-import` : récupération quotidienne des boutiques et tournois officiels, règles de conservation et de suppression, comportement en cas d'échec de la source.

### Modified Capabilities
- `tournaments/discovery` : tournois officiels dans l'annuaire, filtre de source, filtres non applicables, lien Melee, mention de la source, « Voir plus » à la place de la pagination, carte sans limite de 500 et regroupée.

## Impact

- **Base** : deux nouvelles tables (boutiques officielles, tournois officiels) dans `prisma/schema.prisma`. Le changement de schéma est seulement additif.
- **Tâche planifiée** : nouvelle route `/api/cron/import-official-events` et une entrée dans `vercel.json`. Le statut est suivi par `JobStatus`, comme l'import des prix.
- **API** : la réponse de `/api/tournaments/public` devient une liste d'entrées typées par source. La vue carte renvoie des lieux. Nouveau paramètre `source`.
- **Interface** : `PublicDirectory`, nouvelle carte de tournoi officiel, `MapView` (regroupement en grappes). Textes dans les 5 langues.
- **Dépendance** : `leaflet.markercluster` pour regrouper les repères.
- **Dépendance externe** : API non documentée de netdeck.gg. Si elle change, l'import échoue, mais les données de la veille restent affichées.
