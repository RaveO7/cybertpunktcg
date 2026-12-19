import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cardLanguage, defaultChoice, pickPrinting, preferredLanguage, previewPrinting } from "../../src/lib/cards/default-printing";
import type { CollectionItemDTO, PrintingDTO } from "../../src/lib/types";

function printing(id: string, setCode: string, language = "en"): PrintingDTO {
  return {
    id,
    cardId: "corpo-security",
    externalId: id,
    setCode,
    setName: setCode,
    collectorNumber: "001",
    rarity: null,
    language,
    localizedName: null,
    imagePath: null,
    artist: null,
    printedRulesText: null,
    officialFinish: null,
    cardmarketProductId: null,
    marketPrice: null,
    previousMarketPrice: null,
    tcgplayerPrice: null,
    previousTcgplayerPrice: null,
    tcgplayerProductId: null,
  };
}

const item = (printingId: string, quantity: number) => ({ printingId, quantity }) as CollectionItemDTO;

// Tirages réels de Corpo Security (promo alpha en tête, comme dans le catalogue).
const printings = [
  printing("alpha", "alphakit"),
  printing("retail", "welcometonightcityretail"),
  printing("beta", "welcometonightcitybeta"),
  printing("ep-retail", "embracingpowerretailstarterdeck"),
  printing("ep-beta", "embracingpowerbetastarterdeck"),
  printing("fr", "welcometonightcityretail-fr", "fr"),
  printing("ep-fr", "embracingpowerretailstarterdeck-fr", "fr"),
];
const starter = "embracingpowerretailstarterdeck";

describe("tirage par défaut d'une carte de deck", () => {
  it("starter deck : Beta du starter deck", () => {
    assert.equal(pickPrinting(printings, defaultChoice("en", starter), starter)?.id, "ep-beta");
  });

  it("autre deck : Retail du set principal", () => {
    assert.equal(pickPrinting(printings, defaultChoice("en", undefined))?.id, "retail");
  });

  it("français : tirage FR (starter deck d'abord)", () => {
    assert.equal(pickPrinting(printings, defaultChoice("fr", starter), starter)?.id, "ep-fr");
    assert.equal(pickPrinting(printings, defaultChoice("fr", undefined))?.id, "fr");
  });

  it("Beta absente : Retail, puis la langue voulue, puis le premier tirage", () => {
    const retailOnly = printings.filter((entry) => !entry.setCode.includes("beta"));
    assert.equal(pickPrinting(retailOnly, { language: "en", edition: "beta" })?.id, "retail");
    assert.equal(pickPrinting([printing("x", "promo", "fr"), printing("y", "promo2")], { language: "en", edition: "retail" })?.id, "y");
    assert.equal(pickPrinting([printing("x", "promo", "fr")], { language: "en", edition: "retail" })?.id, "x");
  });
});

describe("langue de la collection", () => {
  it("majorité des exemplaires possédés, sinon langue de l'app", () => {
    assert.equal(preferredLanguage([item("fr", 3), item("retail", 2)], printings, "en"), "fr");
    assert.equal(preferredLanguage([item("fr", 1), item("retail", 2)], printings, "fr"), "en");
    assert.equal(preferredLanguage([], printings, "fr"), "fr");
    assert.equal(preferredLanguage([], printings, "de"), "en");
  });
});

describe("langue des cartes de l'interface", () => {
  it("français en français, anglais pour les autres langues", () => {
    assert.equal(cardLanguage("fr"), "fr");
    assert.equal(cardLanguage("en"), "en");
    assert.equal(cardLanguage("de"), "en");
  });

  it("visuel : tirage avec image dans la langue voulue, sinon anglais, sinon le premier avec image", () => {
    const pictured = (id: string, setCode: string, language = "en") => ({ ...printing(id, setCode, language), imagePath: `/img/${id}.webp` });
    const all = [printing("fr-noimg", "a", "fr"), pictured("en", "b"), pictured("fr", "c", "fr")];
    assert.equal(previewPrinting(all, "fr")?.id, "fr");
    assert.equal(previewPrinting(all, "en")?.id, "en");
    assert.equal(previewPrinting(all.slice(0, 2), "fr")?.id, "en");
    assert.equal(previewPrinting([pictured("de", "d", "de")], "fr")?.id, "de");
    assert.equal(previewPrinting([printing("none", "e")], "en"), undefined);
  });
});
