import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { translationStatus } from "../../src/i18n/cards";
import { CARD_BACK_IMAGE } from "../../src/lib/card-image";
import { cardWithNeighbours, publicCards } from "../../src/lib/seo/public-catalog";
import type { CardDTO, CatalogDTO, PrintingDTO } from "../../src/lib/types";

function card(id: string, overrides: Partial<CardDTO> = {}): CardDTO {
  return {
    id,
    externalId: id,
    slug: id,
    name: id.toUpperCase(),
    subname: null,
    canonicalName: id,
    rulesText: `Rules ${id}`,
    flavorText: null,
    color: "Red",
    cardType: "Unit",
    isEddiable: null,
    cost: 1,
    power: 1,
    ram: 1,
    tags: [],
    keywords: [],
    ...overrides,
  };
}

function printing(id: string, cardId: string, overrides: Partial<PrintingDTO> = {}): PrintingDTO {
  return {
    id,
    cardId,
    externalId: id,
    setCode: "welcometonightcityretail",
    setName: "Welcome to Night City",
    collectorNumber: "001",
    rarity: "Common",
    language: "en",
    localizedName: null,
    imagePath: `/card-images/${id}.webp`,
    artist: "Artist",
    printedRulesText: null,
    officialFinish: null,
    cardmarketProductId: null,
    marketPrice: null,
    previousMarketPrice: null,
    tcgplayerPrice: null,
    previousTcgplayerPrice: null,
    tcgplayerProductId: null,
    ...overrides,
  };
}

const catalog: CatalogDTO = {
  sets: [],
  conditions: [],
  hasPrices: true,
  cards: [
    card("v", { name: "V", subname: "Streetkid", color: "Red" }),
    card("jackie", { color: "Blue" }),
    card("adam", { color: "Red" }),
    card("box", { cardType: "Sealed", color: null }),
    card("promo-only", { color: "Green" }),
  ],
  printings: [
    printing("v-en", "v", { collectorNumber: "005a", marketPrice: "12.50" }),
    printing("v-fr", "v", {
      collectorNumber: "005a",
      setCode: "welcometonightcityretail-fr",
      language: "fr",
      localizedName: "V — Gosse Des Rues",
      printedRulesText: "Texte français",
    }),
    printing("jackie-en", "jackie", { collectorNumber: "010" }),
    printing("adam-en", "adam", { collectorNumber: "002", marketPrice: "3.00" }),
    printing("box-p", "box", { setCode: "sealed-box-sets" }),
    printing("promo-p", "promo-only", { setCode: "PRM01", collectorNumber: "P1" }),
  ],
};

describe("seo : catalogue public", () => {
  it("exclut les produits scellés et ordonne par numéro de collection", () => {
    const cards = publicCards(catalog, "en");
    assert.deepEqual(cards.map((c) => c.slug), ["adam", "v", "jackie", "promo-only"]);
  });

  it("nom anglais et impression dont le prix est affiché", () => {
    const v = publicCards(catalog, "fr").find((c) => c.slug === "v")!;
    assert.equal(v.englishName, "V: Streetkid");
    // Prix de l'impression anglaise, même sur la fiche française (l'impression française n'a pas de prix).
    assert.equal(v.marketPrice, "12.50");
    assert.equal(v.pricePrintingId, "v-en");
    const cheapest = publicCards(
      {
        ...catalog,
        printings: [
          printing("x-en", "jackie", { collectorNumber: "010" }),
          printing("x-beta", "jackie", { setCode: "welcometonightcitybeta", marketPrice: "4.00" }),
          printing("x-promo", "jackie", { setCode: "PRM01", marketPrice: "2.00" }),
        ],
      },
      "en",
    ).find((c) => c.slug === "jackie")!;
    // Sans prix pour l'impression principale : la moins chère.
    assert.equal(cheapest.marketPrice, "2.00");
    assert.equal(cheapest.pricePrintingId, "x-promo");
    assert.equal(publicCards(catalog, "en").find((c) => c.slug === "promo-only")!.pricePrintingId, null);
  });

  it("fiche française : nom, texte et image de l'impression française", () => {
    const v = publicCards(catalog, "fr").find((c) => c.slug === "v")!;
    assert.equal(v.name, "V — Gosse Des Rues");
    assert.equal(v.rulesText, "Texte français");
    assert.equal(v.image, "/card-images/v-fr.webp");
    assert.equal(v.thumb, "/card-images/thumb/v-fr.webp");
    assert.equal(v.translated, true);
    assert.equal(v.mainPrintingId, "v-fr");
    assert.equal(v.marketPrice, "12.50");
  });

  it("impression principale sans visuel : vrai visuel d'une autre impression avant le dos de carte", () => {
    const withBack: CatalogDTO = {
      ...catalog,
      printings: [
        printing("jackie-en", "jackie", { collectorNumber: "010", imagePath: CARD_BACK_IMAGE }),
        printing("jackie-promo", "jackie", { setCode: "PRM01", collectorNumber: "P2" }),
        printing("adam-en", "adam", { collectorNumber: "002", imagePath: CARD_BACK_IMAGE }),
      ],
    };
    const cards = publicCards(withBack, "en");
    assert.equal(cards.find((c) => c.slug === "jackie")?.image, "/card-images/jackie-promo.webp");
    assert.equal(cards.find((c) => c.slug === "adam")?.image, CARD_BACK_IMAGE);
  });

  it("repli anglais sans impression française", () => {
    const adam = publicCards(catalog, "fr").find((c) => c.slug === "adam")!;
    assert.equal(adam.name, "ADAM");
    assert.equal(adam.rulesText, "Rules adam");
    assert.equal(adam.translated, false);
    const vEn = publicCards(catalog, "en").find((c) => c.slug === "v")!;
    assert.equal(vEn.name, "V: Streetkid");
  });

  it("fiche allemande : nom et image anglais, texte de règles traduit s'il est à jour", () => {
    const translations = {
      v: { source: "Rules v", text: "Regeln v" },
      adam: { source: "Ancien texte anglais", text: "Veraltete Übersetzung" },
    };
    const cards = publicCards(catalog, "de", translations);
    const v = cards.find((c) => c.slug === "v")!;
    assert.equal(v.name, "V: Streetkid");
    assert.equal(v.image, "/card-images/v-en.webp");
    assert.equal(v.rulesText, "Regeln v");
    assert.equal(v.translated, true);
    // Texte anglais modifié depuis la traduction : l'anglais à jour, signalé comme non traduit.
    const adam = cards.find((c) => c.slug === "adam")!;
    assert.equal(adam.rulesText, "Rules adam");
    assert.equal(adam.translated, false);
    // Pas de traduction : anglais.
    const jackie = cards.find((c) => c.slug === "jackie")!;
    assert.equal(jackie.rulesText, "Rules jackie");
    assert.equal(jackie.translated, false);
  });

  it("une traduction du site ne remplace jamais une impression officielle", () => {
    const v = publicCards(catalog, "fr", { v: { source: "Rules v", text: "Traduction du site" } }).find((c) => c.slug === "v")!;
    assert.equal(v.rulesText, "Texte français");
  });

  it("état des traductions : à jour, périmée, absente", () => {
    const translations = { v: { source: "Rules v", text: "x" }, adam: { source: "old", text: "y" } };
    assert.equal(translationStatus(translations, "v", "Rules v"), "ok");
    assert.equal(translationStatus(translations, "adam", "Rules adam"), "stale");
    assert.equal(translationStatus(translations, "jackie", "Rules jackie"), "missing");
  });

  it("précédente, suivante et même couleur", () => {
    const cards = publicCards(catalog, "en");
    const first = cardWithNeighbours(cards, "adam")!;
    assert.equal(first.previous, null);
    assert.equal(first.next?.slug, "v");
    const middle = cardWithNeighbours(cards, "v")!;
    assert.equal(middle.previous?.slug, "adam");
    assert.equal(middle.next?.slug, "jackie");
    assert.equal(cardWithNeighbours(cards, "inconnue"), null);
  });
});
