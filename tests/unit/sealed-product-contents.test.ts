import { describe, expect, it } from "vitest";
import { openingCatalog, productContentPrintings } from "@/lib/sealed-opening/product-contents";
import type { CardDTO, PrintingDTO, SetDTO } from "@/lib/types";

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
    cardmarketProductId: null,
    marketPrice: null,
    previousMarketPrice: null,
    tcgplayerPrice: null,
    previousTcgplayerPrice: null,
    tcgplayerProductId: null,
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

  it("catalogue de la page d'ouverture : les cartes du produit, sinon toutes les cartes hors scellés", () => {
    const sealed = { ...printing("box", "sealed-booster-boxes", "1"), cardId: "box-card" };
    const unknown = { ...printing("burn", "sealed-boosters", "2"), cardId: "burn-card" };
    const card = (id: string, canonicalName: string) => ({ id, canonicalName }) as CardDTO;
    const set = (code: string) => ({ code }) as SetDTO;
    const full = {
      sets: ["welcometonightcityretail", "boxtoppersretail", "mercdemodeck", "sealed-booster-boxes"].map(set),
      conditions: [],
      cards: [card("box-card", "Welcome to Night City - Retail Booster Box"), card("burn-card", "Edgerunners: Burn Bright Booster")],
      printings: [...catalog, sealed, unknown],
      hasPrices: false,
    };
    const box = openingCatalog(full, "box");
    expect(ids(box.printings)).toEqual(["r2", "r10", "topper"]);
    expect(box.sets.map((entry) => entry.code)).toEqual(["welcometonightcityretail", "boxtoppersretail"]);
    expect(ids(openingCatalog(full, "burn").printings)).toEqual(["topper", "r10", "r2", "fr2", "beta", "heist"]);
  });

  it("produit inconnu ou sans cartes au catalogue : rien", () => {
    expect(productContentPrintings("Edgerunners: Burn Bright Booster", "en", catalog)).toEqual([]);
    expect(productContentPrintings("Pre-Release Beta Kit", "en", [])).toEqual([]);
  });
});
