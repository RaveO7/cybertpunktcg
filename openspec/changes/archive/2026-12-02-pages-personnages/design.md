# Design

## Context

Les pages carrefour (extension, affiliation, illustrateur, couleur) reposent sur `src/lib/seo/card-hubs.ts` (`HubKind`, `cardHubs`, `HUB_ROUTES`), un composant serveur commun (`src/components/public-site/card-hub-pages.tsx`) et une route mince par type. `src/lib/seo/card-characters.ts` sait déjà extraire les personnages d'un nom anglais (`cardCharacters`) et reconnaître deux variantes d'un même nom (`sameCharacter`), pour le bloc « autres cartes du même personnage » des fiches (#131).

Données locales (catalogue public) : V 4 cartes, Jackie Welles 4 (dont « Jackie & V »), Viktor Vektor 3, Goro Takemura 3, 12 personnages à 2 cartes, une trentaine à 1 carte. Les Équipements Satori, Overwatch, The Relic et Dying Night ont la forme « Nom: sous-titre ».

## Goals / Non-Goals

**Goals**
- Le personnage devient un `HubKind` (« character ») : même composant de page, même lien « Parcourir », même sitemap.
- Indexation par langue alignée sur les fiches.

**Non-Goals**
- Aucune donnée en base, aucun texte de lore, aucun prix inventé.
- Pas de changement du bloc « autres cartes du même personnage » des fiches (il garde sa règle actuelle).
- Pas de retouche des autres carrefours au-delà de ce qui découle du type partagé.

## Decisions

1. **Type « character » dans `card-hubs.ts`.** `HUB_KINDS` gagne `"character"`, `HUB_ROUTES.character = "cardCharacter"`. `HUB_MIN_CARDS` devient un seuil par type (`Record<HubKind, number>` : 3 pour les autres, 1 pour les personnages, décision utilisateur).
2. **Fusion des variantes à l'échelle du catalogue.** Le libellé canonique dépend de tout le catalogue (« Jackie » → « Jackie Welles »), donc un regroupement par carte ne suffit pas. `card-characters.ts` exporte `canonicalCharacterNames(cards)` : nom brut → nom canonique (le plus long des noms `sameCharacter`), en ne lisant que les Légendes et Unités. `cardHubs` l'utilise pour le type « character » ; slug = `hubSlug(libellé canonique)` (« Judy Álvarez » → `judy-alvarez`).
3. **`hubsOfCard` par appartenance.** Pour ne pas recalculer la fusion carte par carte, `hubsOfCard` retient les pages qui contiennent la carte (`hub.cards` par slug de carte) ; le résultat est identique pour les types existants.
4. **Langues indexables.** `hubIndexableLocales(kind, slug)` dans `catalog-data.ts` (modèle : `cardIndexableLocales`) : toutes les langues pour les autres types ; pour un personnage, les langues où toutes ses cartes sont `translated`. `hubMetadata` passe `noindex` (langue courante absente) et `indexedLocales` à `pageMetadata`. `hubSitemapEntries` reçoit les cartes de chaque langue et filtre de la même façon.
5. **Titre.** Clé `title.character` = « {name} — toutes ses cartes Cyberpunk TCG » (traduite, sans pronom genré en anglais : « all Cyberpunk TCG cards »). Le nom de marque y figurant déjà, la balise `<title>` reprend ce titre sans le suffixe `metaTitle` « — Cyberpunk TCG ».
6. **Introduction.** Réutilise `hubIntro` (nombre, types, couleurs, coûts, prix si au moins deux cartes ont une cote) ; le détail propre au personnage liste les extensions anglaises où ses cartes sont imprimées (`detail.character`).
7. **Fiche.** Sous le bloc « même personnage » (affiché seulement s'il y a d'autres cartes), un lien « Toutes les cartes de <Nom> » par page personnage de la carte, rendu même sans autre carte (Rebecca).
8. **Route.** `src/app/[locale]/cartes/personnage/[slug]/page.tsx` copie la route affiliation ; segments localisés dans `src/i18n/routing.ts`, clé `cardCharacter` dans `PUBLIC_ROUTES`.

## Risks / Trade-offs

- Seuil 1 : une page à une carte ressemble à la fiche. Atténué par l'introduction (types, extensions, coût) et la liste des autres personnages ; choix assumé par l'utilisateur.
- Fusion par préfixe : un futur « V » et « V. Smith » ne fusionneraient pas (espace requis), un futur « Jackie Chan » fusionnerait avec « Jackie » seul. Acceptable aujourd'hui ; la règle est celle déjà utilisée par les fiches.
- ~45 pages × 5 langues de plus au build (prérendu) : coût faible, le catalogue est déjà en cache.
