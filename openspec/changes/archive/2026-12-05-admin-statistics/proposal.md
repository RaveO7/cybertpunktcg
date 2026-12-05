# Proposition : statistiques d'administration

## Pourquoi

L'administrateur n'a aucune vue d'ensemble du site : pour savoir combien de comptes sont actifs, si les tournois prennent ou si des erreurs remontent, il faut ouvrir la base ou des scripts. Vercel Web Analytics compte bien les visites, mais seulement dans son tableau de bord, sur 30 jours (plan Hobby) et avec un plafond de 50 000 événements par mois. Une page de statistiques dans `/admin` réunit ces chiffres, avec un suivi d'audience maison gardé 90 jours.

## Ce qui change

- **Suivi d'audience maison, anonyme et sans cookie** : chaque page affichée envoie une mesure (chemin, source externe, type d'appareil, pays, connecté ou non). Les visiteurs uniques sont comptés par une empreinte du jour : IP et navigateur hachés avec un sel aléatoire tiré chaque jour et effacé le lendemain, jamais stockés en clair. Les robots et les pages `/admin` ne sont pas comptés. Données gardées 90 jours, puis purgées par le cron quotidien.
- **Nouvelle page `/admin/statistiques`**, réservée aux administrateurs, avec un sélecteur de période (7, 30 ou 90 jours) et une comparaison avec la période précédente :
  - **Audience** (suivi maison) : pages vues et visiteurs par jour (courbe), pages les plus vues, sources, appareils, pays, langues.
  - **Vercel Analytics** : pages vues, visiteurs et pages les plus vues, lus par l'API de requête Web Analytics (fenêtre limitée à 30 jours). Sans jeton configuré, le bloc affiche « non configuré » ; en cas d'échec de l'API, le bloc affiche une erreur sans casser la page.
  - **Comptes** : total, nouveaux comptes sur la période, comptes actifs (session ouverte ou prolongée sur la période), comptes publics, mode de connexion (mot de passe, Google, Apple).
  - **Activité** : cartes ajoutées ou modifiées en collection, decks créés, souhaits ajoutés, ventes enregistrées, alertes de vente, partages créés, abonnements aux notifications.
  - **Tournois et boutiques** : tournois créés et par statut, joueurs inscrits, boutiques en attente de vérification et validées, tournois officiels importés à venir.
  - **Santé technique** : erreurs JavaScript des visiteurs (nombre et messages les plus fréquents), état des tâches planifiées (dernier passage, échecs consécutifs).
- `/admin` gagne un lien vers les statistiques.
- La politique de confidentialité mentionne le suivi maison et sa durée de conservation.
- Mise en place : jeton Vercel dédié (lecture des statistiques), rangé en variable d'environnement de production.

## Capacités

### Nouvelles capacités
- `site/audience-tracking` : mesure d'audience maison (collecte anonyme, exclusions, conservation 90 jours).
- `admin/statistics` : page de statistiques réservée aux administrateurs (période, blocs, Vercel Analytics).

### Capacités modifiées
Aucune.

## Impact

- **Schéma Prisma** : nouvelles tables `PageView` (une ligne par page vue) et `StatsSalt` (sel du jour). Arrêt obligatoire avant fusion (modification de `prisma/schema.prisma`).
- **API** : `POST /api/stats/view` (ouverte, limitée par IP) ; `GET /api/admin/statistics?days=7|30|90` (admin).
- **Client** : un composant léger dans `SiteShell` envoie la mesure à chaque changement de page, après l'affichage (comme `DeferredAnalytics`).
- **Cron quotidien** (`/api/cron/import-prices`) : purge des pages vues de plus de 90 jours et des sels des jours passés.
- **Variables d'environnement** : `VERCEL_ANALYTICS_TOKEN`.
- **i18n** : nouveau bloc de textes pour la page (5 langues), texte de confidentialité mis à jour (5 langues).
- Hors périmètre : export des données, alertes, statistiques par utilisateur, Speed Insights (pas d'API publique : lien vers le tableau de bord Vercel seulement), suivi d'événements personnalisés.
