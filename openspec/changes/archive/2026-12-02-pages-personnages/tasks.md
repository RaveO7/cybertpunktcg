# Tasks

## 1. Regroupement des personnages

- [x] 1.1 `card-characters.ts` : `canonicalCharacterNames(cards)`, `characterCardNames(card)` (Légendes et Unités seulement, nom canonique = le plus complet). Vérif : tests unitaires `tests/unit/seo-card-characters.test.ts` (fusion Jackie/Jackie Welles, Jackie & V, Équipement exclu, nom sans deux-points).
- [x] 1.2 `card-hubs.ts` : type `character`, `HUB_ROUTES.character`, seuil par type, `cardHubs` pour les personnages, `hubsOfCard` par appartenance. Vérif : `tests/unit/seo-card-hubs.test.ts` (slugs, seuil 1, carte sur deux pages, types existants inchangés).

## 2. Route et métadonnées

- [x] 2.1 Segments localisés dans `src/i18n/routing.ts`, `cardCharacter` dans `PUBLIC_ROUTES`. Vérif : `tests/unit/seo-routes.test.ts` étendu (5 langues).
- [x] 2.2 Route `src/app/[locale]/cartes/personnage/[slug]/page.tsx`. Vérif : typecheck (hook) + e2e.
- [x] 2.3 `hubIndexableLocales` + `hubMetadata` (noindex, hreflang des seules langues indexables, titre sans double marque). Vérif : test unitaire de la règle d'indexation.
- [x] 2.4 Sitemap : pages personnage dans les seules langues indexables. Vérif : test unitaire du sitemap (entrées et alternates).

## 3. Contenu et maillage

- [x] 3.1 Messages `cardHub` (title, intro, detail, browseKind `character`) et `card` (« Toutes les cartes de {name} ») dans les 5 langues. Vérif : test de parité des messages (hook).
- [x] 3.2 `card-hub-pages.tsx` : détail « extensions » pour le personnage, titre de page. Vérif : e2e.
- [x] 3.3 `card-page.tsx` : lien vers chaque page personnage de la carte, même sans autre carte. Vérif : e2e sur une fiche à deux personnages.

## 4. Vérifications

- [x] 4.1 e2e `tests/e2e/character-pages.spec.ts` (desktop + Pixel) : page Goro Takemura (titre, cartes, liens, JSON-LD), page à une carte, 404, lien depuis la fiche « Jackie & V », groupe « Par personnage » sur `/cartes`.
- [x] 4.2 Captures desktop + mobile de `en/cards/character/goro-takemura`, `cartes/personnage/hanako-arasaka` et d'une fiche, en visiteur.
- [ ] 4.3 Preview : `/en/cards/character/goro-takemura` et `/fr/cartes/personnage/hanako-arasaka` (statut, canonique, hreflang, sitemap).
