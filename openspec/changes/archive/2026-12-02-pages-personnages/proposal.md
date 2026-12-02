# Proposal

## Why

Les recherches de noms de personnages sont mal classées (Search Console, 90 jours au 01/12/2026) : « goro takemura » en position 57, « hanako arasaka » 35,5, « cyberpunk tcg evelyn » 45, « cyberpunk tcg rebecca » 54, « cyberpunk tcg adam smasher » 28, « lucyna kushinada card » 24, « johnny silverhand cyberpunk tcg » 11. Aucune page ne cible ces requêtes : seules les fiches remontent, chacune ne portant qu'une version du personnage.

## What Changes

- Nouveau type de page carrefour « personnage » : une page par personnage nommé sur une Légende ou une Unité (forme « Personnage: sous-titre »), regroupant toutes ses cartes, dès une carte.
- Fusion des variantes de nom (« Jackie » / « Jackie Welles ») sous le nom le plus complet ; une carte à deux personnages (« Jackie & V ») figure sur les deux pages. Les Équipements (« Satori: Sword of Saburo »…) ne créent pas de personnage.
- Routes localisées : fr `/cartes/personnage/<slug>`, en `/cards/character/<slug>`, de `/karten/charakter/<slug>`, es `/cartas/personaje/<slug>`, it `/carte/personaggio/<slug>` ; canonique, hreflang, x-default, sitemap.
- Indexation par langue comme les fiches : une langue n'est indexée que si toutes les cartes de la page y sont traduites, sinon `noindex` et absente du sitemap et des hreflang.
- Contenu : titre « <Nom> — toutes ses cartes Cyberpunk TCG », introduction tirée des données (nombre, types, couleurs, coûts, extensions, cote Cardmarket si elle existe), cartes par type dans l'ordre du catalogue, JSON-LD BreadcrumbList + ItemList, liens vers les autres personnages.
- Maillage : lien « Toutes les cartes de <personnage> » sur chaque fiche concernée ; personnages listés dans « Parcourir les cartes » de la liste des cartes.

## Capabilities

### New Capabilities
- `catalog/character-pages`: pages publiques regroupant toutes les cartes d'un personnage, leur indexation par langue et les liens qui y mènent.

### Modified Capabilities
<!-- Aucune : les autres pages carrefour ne changent pas de comportement. -->

## Impact

- `src/lib/seo/card-hubs.ts`, `src/lib/seo/card-characters.ts` (nouveau type « character »), `src/lib/seo/sitemap.ts`, `src/lib/seo/catalog-data.ts`.
- `src/components/public-site/card-hub-pages.tsx`, `card-page.tsx` ; nouvelle route `src/app/[locale]/cartes/personnage/[slug]/page.tsx`.
- `src/i18n/routing.ts`, `src/i18n/paths.ts`, messages `cardHub` et `card` des 5 langues.
- Aucune donnée en base, aucun changement de `prisma/schema.prisma`.
