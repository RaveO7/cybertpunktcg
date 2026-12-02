import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { LOCALES, type Locale } from "../../src/i18n/config";
import { displayedPath, formatRoute, matchRoute } from "../../src/i18n/match";
import {
  alternatePath,
  landingSectionPath,
  languageAlternates,
  localizedPath,
  publicRouteOfPath,
  routePath,
} from "../../src/i18n/paths";
import { pathnames, type AppPathname } from "../../src/i18n/routing";

describe("seo : routes localisées", () => {
  // Même page dans chaque langue : fr, en, de, es, it.
  const pages: Record<Locale, string>[] = [
    { fr: "/fr", en: "/en", de: "/de", es: "/es", it: "/it" },
    { fr: "/fr/cartes", en: "/en/cards", de: "/de/karten", es: "/es/cartas", it: "/it/carte" },
    {
      fr: "/fr/cartes/v-streetkid",
      en: "/en/cards/v-streetkid",
      de: "/de/karten/v-streetkid",
      es: "/es/cartas/v-streetkid",
      it: "/it/carte/v-streetkid",
    },
    { fr: "/fr/cartes/extension/x", en: "/en/cards/set/x", de: "/de/karten/edition/x", es: "/es/cartas/expansion/x", it: "/it/carte/espansione/x" },
    {
      fr: "/fr/cartes/affiliation/x",
      en: "/en/cards/affiliation/x",
      de: "/de/karten/zugehoerigkeit/x",
      es: "/es/cartas/afiliacion/x",
      it: "/it/carte/affiliazione/x",
    },
    {
      fr: "/fr/cartes/illustrateur/x",
      en: "/en/cards/artist/x",
      de: "/de/karten/illustrator/x",
      es: "/es/cartas/ilustrador/x",
      it: "/it/carte/illustratore/x",
    },
    { fr: "/fr/cartes/couleur/red", en: "/en/cards/color/red", de: "/de/karten/farbe/red", es: "/es/cartas/color/red", it: "/it/carte/colore/red" },
    {
      fr: "/fr/cartes/personnage/v",
      en: "/en/cards/character/v",
      de: "/de/karten/charakter/v",
      es: "/es/cartas/personaje/v",
      it: "/it/carte/personaggio/v",
    },
    {
      fr: "/fr/tournois/publics/abc123",
      en: "/en/tournaments/abc123",
      de: "/de/turniere/abc123",
      es: "/es/torneos/abc123",
      it: "/it/tornei/abc123",
    },
    {
      fr: "/fr/boutiques/arasaka-games",
      en: "/en/shops/arasaka-games",
      de: "/de/shops/arasaka-games",
      es: "/es/tiendas/arasaka-games",
      it: "/it/negozi/arasaka-games",
    },
    { fr: "/fr/cgu", en: "/en/terms", de: "/de/nutzungsbedingungen", es: "/es/condiciones", it: "/it/termini" },
    // Connexion : page publique (noindex), même chemin dans toutes les langues.
    { fr: "/fr/connexion", en: "/en/connexion", de: "/de/connexion", es: "/es/connexion", it: "/it/connexion" },
  ];

  it("fait correspondre chaque page dans toutes les langues", () => {
    for (const page of pages) {
      for (const from of LOCALES) {
        assert.equal(publicRouteOfPath(page[from])?.locale, from, page[from]);
        for (const to of LOCALES) assert.equal(alternatePath(page[from], null, to), page[to], `${page[from]} → ${to}`);
      }
    }
  });

  it("extrait et réencode les paramètres dynamiques", () => {
    assert.deepEqual(publicRouteOfPath("/en/shops/arasaka-games"), { key: "shop", locale: "en", params: { slug: "arasaka-games" } });
    assert.equal(localizedPath("card", "fr", { slug: "a b" }), "/fr/cartes/a%20b");
    assert.deepEqual(publicRouteOfPath("/fr/cartes/a%20b")?.params, { slug: "a b" });
  });

  it("conserve la query", () => {
    assert.equal(alternatePath("/fr/boutiques/x", "?view=map", "en"), "/en/shops/x?view=map");
    assert.equal(localizedPath("home", "en", {}, new URLSearchParams({ ref: "a" })), "/en?ref=a");
    assert.equal(alternatePath("/fr/tournois/publics", "?country=FR", "en"), "/en/tournois/publics?country=FR");
  });

  it("ignore la barre finale", () => {
    assert.equal(publicRouteOfPath("/fr/cartes/v/")?.key, "card");
  });

  it("localise aussi les écrans de l'application, sans en faire des pages publiques", () => {
    assert.equal(alternatePath("/fr/decks", null, "de"), "/de/decks");
    assert.equal(alternatePath("/de/decks", null, "fr"), "/fr/decks");
    assert.equal(alternatePath("/fr/tournois/abc", null, "it"), "/it/tournois/abc");
    for (const path of ["/fr/cards", "/fr/decks", "/fr/tournois", "/fr/tournois/abc", "/fr/classeur/x", "/fr/deck/x", "/de/deck/x", "/fr/tournois/publics", "/fr/boutiques", "/fr/comment-jouer"]) {
      assert.equal(publicRouteOfPath(path), null, path);
    }
  });

  it("deck partagé : même chemin dans toutes les langues, distinct de la liste des decks", () => {
    assert.equal(matchRoute("/de/deck/abc")?.route, "/deck/[token]");
    assert.equal(matchRoute("/fr/decks")?.route, "/decks");
    assert.equal(formatRoute("/deck/[token]", "it", { token: "abc" }), "/it/deck/abc");
    assert.equal(alternatePath("/fr/deck/abc", null, "en"), "/en/deck/abc");
  });

  it("explorateur : /fr/cards en français, /<langue>/explorer ailleurs ; /en/cards reste la liste publique", () => {
    assert.equal(alternatePath("/fr/cards", null, "en"), "/en/explorer");
    assert.equal(alternatePath("/en/explorer", "?q=v", "fr"), "/fr/cards?q=v");
    assert.equal(publicRouteOfPath("/en/cards")?.key, "cards");
    assert.equal(matchRoute("/fr/cards")?.route, "/cards");
    // Ancienne adresse française sans préfixe : reconnue (le proxy la renvoie vers « /fr/cards »).
    assert.equal(matchRoute("/cards")?.locale, "fr");
  });

  it("URL inconnue : aucune correspondance", () => {
    assert.equal(alternatePath("/nl/cards", null, "fr"), null);
    assert.equal(alternatePath("/de/cards/v", null, "fr"), null);
  });

  it("ancres des annuaires sur l'accueil", () => {
    assert.equal(landingSectionPath("tournaments", "fr"), "/fr#tournois");
    assert.equal(landingSectionPath("shops", "en"), "/en#shops");
    assert.equal(landingSectionPath("tournaments", "it"), "/it#tornei");
  });

  it("déclare les cinq langues et x-default", () => {
    assert.deepEqual(languageAlternates("card", { slug: "v-streetkid" }), {
      fr: "/fr/cartes/v-streetkid",
      en: "/en/cards/v-streetkid",
      de: "/de/karten/v-streetkid",
      es: "/es/cartas/v-streetkid",
      it: "/it/carte/v-streetkid",
      "x-default": "/en/cards/v-streetkid",
    });
  });

  it("traduit un chemin interne (segments français) en URL affichée", () => {
    // Rendu serveur : le chemin réécrit « /es/cartes/x » ne doit jamais sortir dans un lien.
    assert.equal(displayedPath("/cartes/rockn-rockerboy", "es"), "/es/cartas/rockn-rockerboy");
    assert.equal(displayedPath("/cards", "en"), "/en/explorer");
    assert.equal(displayedPath("/cartes", "en"), "/en/cards");
    assert.equal(displayedPath("/tournois/publics", "de"), "/de/tournois/publics");
    assert.equal(displayedPath("/tournois/publics/abc", "de"), "/de/turniere/abc");
    assert.equal(displayedPath("/", "it"), "/it");
    // Hors de la liste des routes (tableau de bord) : même chemin, préfixé.
    assert.equal(displayedPath("/tableau-de-bord", "de"), "/de/tableau-de-bord");
  });

  it("le formateur du proxy donne les mêmes URL que next-intl", () => {
    for (const route of Object.keys(pathnames) as AppPathname[]) {
      const params = Object.fromEntries([...route.matchAll(/\[(\w+)\]/g)].map(([, name]) => [name, "x y"]));
      for (const locale of LOCALES) assert.equal(formatRoute(route, locale, params), routePath(route, locale, params), `${route} ${locale}`);
    }
  });
});
