import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cardHubs, findCardHub, hubSlug, hubsOfCard, allCardHubs, nearestInHub, hubIndexableLocales, HUB_MIN_CARDS } from "../../src/lib/seo/card-hubs";
import { LOCALES, type Locale } from "../../src/i18n/config";
import type { PublicCard, PublicPrinting } from "../../src/lib/seo/public-catalog";

function printing(overrides: Partial<PublicPrinting> = {}): PublicPrinting {
  return {
    id: "p",
    setCode: "welcometonightcityretail",
    setName: "Welcome to Night City — Retail",
    collectorNumber: "001",
    rarity: "Common",
    language: "en",
    artist: "Ada",
    image: null,
    thumb: null,
    marketPrice: null,
    cardmarketProductId: null,
    ...overrides,
  };
}

function card(slug: string, overrides: Partial<PublicCard> = {}): PublicCard {
  return {
    id: slug,
    slug,
    mainPrintingId: null,
    name: slug,
    englishName: slug,
    translated: true,
    color: "Red",
    cardType: "Unit",
    legal: true,
    cost: 1,
    power: 1,
    ram: 1,
    rulesText: null,
    flavorText: null,
    keywords: [],
    tags: [],
    image: null,
    thumb: null,
    artist: null,
    marketPrice: null,
    pricePrintingId: null,
    printings: [printing({ id: `${slug}-en` })],
    ...overrides,
  };
}

describe("seo : pages carrefour du catalogue", () => {
  it("identifiant d'URL sans accents ni ponctuation", () => {
    assert.equal(hubSlug("Tyger Claws"), "tyger-claws");
    assert.equal(hubSlug("Maine's Crew"), "maine-s-crew");
    assert.equal(hubSlug("Welcome to Night City — Retail"), "welcome-to-night-city-retail");
    assert.equal(hubSlug("Zoé Ğüler"), "zoe-guler");
    assert.equal(hubSlug("Łukasz Poller"), "lukasz-poller");
    assert.equal(hubSlug("Michał Dziekan"), "michal-dziekan");
  });

  it(`une page seulement à partir de ${HUB_MIN_CARDS.affiliation} cartes, la plus fournie d'abord`, () => {
    const cards = [
      card("a", { tags: ["Ganger", "Merc"] }),
      card("b", { tags: ["Ganger", "Merc"] }),
      card("c", { tags: ["Ganger", "Merc", "NCPD"] }),
      card("d", { tags: ["Ganger", "Merc", "NCPD"] }),
      card("e", { tags: ["Ganger", "NCPD"] }),
    ];
    const hubs = cardHubs(cards, "affiliation");
    assert.deepEqual(hubs.map((hub) => [hub.slug, hub.cards.length]), [["ganger", 5], ["merc", 4]]);
    // 3 cartes : trop peu (Google les explore sans les indexer).
    assert.equal(findCardHub(cards, "affiliation", "ncpd"), null);
    assert.equal(findCardHub(cards, "affiliation", "merc")?.label, "Merc");
  });

  it("extensions : impressions anglaises seulement (les éditions françaises feraient des doublons)", () => {
    const fr = printing({ id: "fr", language: "fr", setName: "Welcome to Night City — Retail — FR" });
    const cards = ["a", "b", "c", "d"].map((slug) => card(slug, { printings: [printing({ id: `${slug}-en` }), fr] }));
    assert.deepEqual(cardHubs(cards, "set").map((hub) => hub.slug), ["welcome-to-night-city-retail"]);
  });

  it("illustrateurs et couleurs ; une carte n'est comptée qu'une fois par regroupement", () => {
    const cards = ["a", "b", "c", "d"].map((slug) =>
      card(slug, { color: "Blue", printings: [printing({ id: `${slug}-1` }), printing({ id: `${slug}-2`, setName: "Beta" })] }),
    );
    assert.deepEqual(cardHubs(cards, "artist").map((hub) => [hub.slug, hub.cards.length]), [["ada", 4]]);
    assert.deepEqual(cardHubs(cards, "color").map((hub) => [hub.label, hub.cards.length]), [["Blue", 4]]);
    assert.deepEqual(cardHubs([...cards, card("z", { color: null })], "color").map((hub) => hub.cards.length), [4]);
  });

  it("regroupements d'une carte et cartes voisines dans l'ordre du catalogue", () => {
    const cards = ["a", "b", "c", "d", "e"].map((slug) => card(slug, { tags: slug === "b" ? [] : ["Arasaka"] }));
    const hubs = allCardHubs(cards);
    const [arasaka] = hubsOfCard(hubs, cards[2], "affiliation");
    assert.equal(arasaka.slug, "arasaka");
    assert.deepEqual(hubsOfCard(hubs, cards[1], "affiliation"), []);
    assert.deepEqual(nearestInHub(arasaka, cards, cards[2], 2).map((c) => c.slug), ["d", "a"]);
  });

  describe("personnages", () => {
    const named = (slug: string, englishName: string, overrides: Partial<PublicCard> = {}) => card(slug, { englishName, name: englishName, ...overrides });
    const cards = [
      named("v-streetkid", "V: Streetkid", { cardType: "Legend" }),
      named("duo", "Jackie & V: Chooms to the End", { cardType: "Legend" }),
      named("jackie", "Jackie Welles: Ride or Die Choom"),
      named("rebecca", "Rebecca: Having a Moment", { cardType: "Legend" }),
      named("satori", "Satori: Sword of Saburo", { cardType: "Gear" }),
      named("judy", "Judy Álvarez: Nothing to Doubt"),
      named("bouncer", "Afterlife Bouncer"),
    ];

    it("une page dès une carte, variantes fusionnées sous le nom le plus complet, Équipements exclus", () => {
      const hubs = cardHubs(cards, "character");
      assert.deepEqual(
        hubs.map((hub) => [hub.slug, hub.label, hub.cards.map((c) => c.slug)]),
        [
          ["jackie-welles", "Jackie Welles", ["duo", "jackie"]],
          ["v", "V", ["v-streetkid", "duo"]],
          ["judy-alvarez", "Judy Álvarez", ["judy"]],
          ["rebecca", "Rebecca", ["rebecca"]],
        ],
      );
      assert.equal(findCardHub(cards, "character", "satori"), null);
      assert.equal(findCardHub(cards, "character", "jackie"), null);
    });

    it("une carte à deux personnages renvoie vers les deux pages", () => {
      const hubs = allCardHubs(cards);
      assert.deepEqual(hubsOfCard(hubs, cards[1], "character").map((hub) => hub.slug), ["jackie-welles", "v"]);
      assert.deepEqual(hubsOfCard(hubs, cards[6], "character"), []);
    });

    it("indexée seulement dans les langues où toutes ses cartes sont traduites ; autres types : toutes les langues", () => {
      const translatedExcept = (slugs: string[]) => cards.map((c) => ({ ...c, translated: !slugs.includes(c.slug) }));
      const byLocale = new Map<Locale, PublicCard[]>([
        ["fr", translatedExcept(["jackie"])],
        ["en", cards],
        ["de", cards],
        ["es", translatedExcept(["rebecca"])],
        ["it", cards],
      ]);
      const jackie = findCardHub(cards, "character", "jackie-welles");
      const v = findCardHub(cards, "character", "v");
      assert.ok(jackie && v);
      assert.deepEqual(hubIndexableLocales(jackie, byLocale), ["en", "de", "es", "it"]);
      assert.deepEqual(hubIndexableLocales(v, byLocale), LOCALES);
      const [red] = cardHubs(translatedExcept(["duo"]), "color");
      assert.deepEqual(hubIndexableLocales(red, new Map()), LOCALES);
    });
  });
});
