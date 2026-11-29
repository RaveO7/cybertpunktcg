import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cardHubs, findCardHub, hubSlug, hubsOfCard, allCardHubs, nearestInHub, HUB_MIN_CARDS } from "../../src/lib/seo/card-hubs";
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

  it(`une page seulement à partir de ${HUB_MIN_CARDS} cartes, la plus fournie d'abord`, () => {
    const cards = [
      card("a", { tags: ["Ganger", "Merc"] }),
      card("b", { tags: ["Ganger", "Merc"] }),
      card("c", { tags: ["Ganger", "Merc"] }),
      card("d", { tags: ["Ganger", "NCPD"] }),
    ];
    const hubs = cardHubs(cards, "affiliation");
    assert.deepEqual(hubs.map((hub) => [hub.slug, hub.cards.length]), [["ganger", 4], ["merc", 3]]);
    assert.equal(findCardHub(cards, "affiliation", "ncpd"), null);
    assert.equal(findCardHub(cards, "affiliation", "merc")?.label, "Merc");
  });

  it("extensions : impressions anglaises seulement (les éditions françaises feraient des doublons)", () => {
    const fr = printing({ id: "fr", language: "fr", setName: "Welcome to Night City — Retail — FR" });
    const cards = ["a", "b", "c"].map((slug) => card(slug, { printings: [printing({ id: `${slug}-en` }), fr] }));
    assert.deepEqual(cardHubs(cards, "set").map((hub) => hub.slug), ["welcome-to-night-city-retail"]);
  });

  it("illustrateurs et couleurs ; une carte n'est comptée qu'une fois par regroupement", () => {
    const cards = ["a", "b", "c"].map((slug) =>
      card(slug, { color: "Blue", printings: [printing({ id: `${slug}-1` }), printing({ id: `${slug}-2`, setName: "Beta" })] }),
    );
    assert.deepEqual(cardHubs(cards, "artist").map((hub) => [hub.slug, hub.cards.length]), [["ada", 3]]);
    assert.deepEqual(cardHubs(cards, "color").map((hub) => [hub.label, hub.cards.length]), [["Blue", 3]]);
    assert.deepEqual(cardHubs([...cards, card("d", { color: null })], "color").map((hub) => hub.cards.length), [3]);
  });

  it("regroupements d'une carte et cartes voisines dans l'ordre du catalogue", () => {
    const cards = ["a", "b", "c", "d", "e"].map((slug) => card(slug, { tags: slug === "b" ? [] : ["Arasaka"] }));
    const hubs = allCardHubs(cards);
    const [arasaka] = hubsOfCard(hubs, cards[2], "affiliation");
    assert.equal(arasaka.slug, "arasaka");
    assert.deepEqual(hubsOfCard(hubs, cards[1], "affiliation"), []);
    assert.deepEqual(nearestInHub(arasaka, cards, cards[2], 2).map((c) => c.slug), ["d", "a"]);
  });
});
