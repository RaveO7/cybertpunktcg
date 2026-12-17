import { describe, expect, it } from "vitest";
import { productContentPrintings } from "@/lib/sealed-opening/product-contents";
import type { PrintingDTO } from "@/lib/types";

function printing(id: string, setCode: string, collectorNumber: string): PrintingDTO {
  return {
    id,
    cardId: id,
    externalId: id,
    setCode,
    setName: setCode,
    collectorNumber,
    rarity: null,
    language: setCode.endsWith("-fr") ? "fr" : "en",
    localizedName: null,
    imagePath: null,
    artist: null,
    printedRulesText: null,
    officialFinish: null,
    marketPrice: null,
    previousMarketPrice: null,
  };
}

const catalog = [
  printing("topper", "boxtoppersretail", "1"),
  printing("r10", "welcometonightcityretail", "10"),
  printing("r2", "welcometonightcityretail", "2"),
  printing("fr2", "welcometonightcityretail-fr", "2"),
  printing("beta", "welcometonightcitybeta", "1"),
  printing("heist", "mercdemodeck", "1"),
];

const ids = (list: PrintingDTO[]) => list.map((entry) => entry.id);

describe("productContentPrintings", () => {
  it("un booster : les cartes de son extension, par numéro", () => {
    expect(ids(productContentPrintings("Welcome to Night City - Retail Booster", "en", catalog))).toEqual(["r2", "r10"]);
  });

  it("une boîte : l'extension puis ses box toppers", () => {
    expect(ids(productContentPrintings("Welcome to Night City - Retail Booster Box", "en", catalog))).toEqual(["r2", "r10", "topper"]);
  });

  it("un produit français : la version française de l'extension quand elle existe", () => {
    expect(ids(productContentPrintings("Welcome to Night City - Retail Booster Box", "fr", catalog))).toEqual(["fr2", "topper"]);
  });

  it("deck de démo : sa liste vérifiée", () => {
    expect(ids(productContentPrintings("The Heist - Demo Deck", "en", catalog))).toEqual(["heist"]);
  });

  it("produit inconnu ou sans cartes au catalogue : rien", () => {
    expect(productContentPrintings("Edgerunners: Burn Bright Booster", "en", catalog)).toEqual([]);
    expect(productContentPrintings("Pre-Release Beta Kit", "en", [])).toEqual([]);
  });
});
