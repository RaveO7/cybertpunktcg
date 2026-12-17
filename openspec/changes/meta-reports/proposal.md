# Proposition

## Pourquoi

Le site n'a presque aucun contenu qui change chaque semaine. Il manque donc deux choses : une raison pour les moteurs de recherche de revenir l'explorer, et une raison pour les joueurs de le partager. Or le robot d'import récupère déjà chaque jour les tops hebdomadaires, les tournois et les saisons, mais ces rapports ne sont visibles que dans les classements de chaque deck.

Une page publique par rapport, comme « Méta de la semaine 48 », donnerait sans travail manuel ce qu'apporterait un blog d'actualités : un nouvel article indexable à chaque import, des liens internes vers les fiches de cartes et un fil RSS que les serveurs Discord peuvent suivre.

## Ce qui change

- **Une page publique et indexable par rapport importé**, à l'adresse `/decks/meta/rapports/<slug>`. Les types de rapports concernés sont l'hebdomadaire, le tournoi et la saison. Le classement LJD n'est pas concerné : c'est un relevé en continu, déjà visible dans l'onglet Méta. La page présente :
  - le classement : la place, les Legends du deck et un lien vers sa page ;
  - les archétypes représentés ;
  - les cartes les plus jouées, avec un lien vers leur fiche ;
  - l'évolution par rapport au rapport précédent du même type : nouveaux trios, trios disparus, meilleure place qui monte ou descend ;
  - un lien vers la source ;
  - la navigation vers le rapport précédent et le rapport suivant.
- Tout le contenu est calculé à partir des données importées. Aucun texte rédactionnel n'est inventé et aucun pseudo de joueur n'apparaît.
- **Une page d'index** `/decks/meta/rapports` liste les rapports, du plus récent au plus ancien. L'onglet Méta y renvoie.
- **Un fil RSS par langue** annonce chaque nouveau rapport. Il peut alimenter un bot Discord ou un agrégateur sans action de notre part.
- **Référencement** :
  - pages incluses dans le sitemap, datées par leur dernier import, ce qui les signale aussi à IndexNow par le mécanisme existant ;
  - balises hreflang pour les 5 langues ;
  - titre et description propres à chaque page.
- **Traductions** en 5 langues pour tous les libellés.

Hors du périmètre :
- guides de deck rédigés ou obtenus par simulation ;
- images de partage propres à chaque rapport ;
- publication automatique sur les réseaux sociaux.

## Capacités

### Nouvelles capacités
- `decks/meta-reports` : pages publiques des rapports méta (index, page d'un rapport, évolution, fil RSS).

### Capacités modifiées
- `seo/crawling` : le sitemap liste aussi la page d'index des rapports et chaque page de rapport.

## Impact

- **Nouvelles routes**, avec le même chemin dans toutes les langues, comme `/decks/meta` :
  - `src/app/[locale]/decks/meta/rapports/page.tsx`
  - `src/app/[locale]/decks/meta/rapports/[slug]/page.tsx`
  - une route de fil RSS
- **Fichiers à modifier** :
  - `src/i18n/routing.ts` et `src/i18n/paths.ts` (`PUBLIC_ROUTES`) ;
  - `src/lib/seo/sitemap.ts` ;
  - l'en-tête de l'onglet Méta.
- **Nouveaux fichiers** :
  - lecture et calculs dans `src/lib/meta-decks/` (lecture d'un rapport, résumé et évolution sous forme de fonctions pures) ;
  - composants dans `src/components/decks/meta/reports/`.
- **Schéma de base** : aucun changement. `MetaEvent`, `MetaDeckAppearance` et `MetaDeckCard` suffisent.
- **Robot d'import** : inchangé. Les nouvelles pages apparaissent dès qu'un rapport est importé.
