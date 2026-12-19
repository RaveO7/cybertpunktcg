import { describe, expect, it } from "vitest";
import { matchTcgplayerPrices, setCodeForGroup } from "@/lib/tcgplayer/match";
import { marketPriceByProduct, toTcgProduct } from "@/lib/tcgplayer/parse";
import { parseEcbCsv } from "@/lib/price-import/exchange-rates";

const sets = [
  { code: "welcometonightcityretail", name: "Welcome to Night City — Retail" },
  { code: "welcometonightcityretail-fr", name: "Welcome to Night City — Retail — FR" },
  { code: "nightcitybrawls1", name: "Night City Brawl S 1" },
];
const printings = [
  { id: "reaper", setCode: "welcometonightcityretail", collectorNumber: "098", name: "(Don't Fear) The Reaper" },
  { id: "judy", setCode: "welcometonightcityretail", collectorNumber: "108", name: "Judy Alvarez - Braindance Maestro" },
  { id: "judy-fr", setCode: "welcometonightcityretail-fr", collectorNumber: "108", name: "Judy Alvarez - Braindance Maestro" },
  { id: "brawl", setCode: "nightcitybrawls1", collectorNumber: "12", name: "Delamain Cab" },
];
const number = (value: string) => [{ name: "Number", value }];

describe("marketPriceByProduct", () => {
  it("prend la finition Normal, sinon la seule finition vendue", () => {
    const prices = marketPriceByProduct([
      { productId: 1, marketPrice: 0.3, subTypeName: "Foil" },
      { productId: 1, marketPrice: 0.1, subTypeName: "Normal" },
      { productId: 2, marketPrice: 0.92, subTypeName: "Foil" },
      { productId: 3, marketPrice: null, subTypeName: "Normal" },
    ]);
    expect(prices).toEqual(new Map([[1, 0.1], [2, 0.92]]));
  });
});

describe("setCodeForGroup", () => {
  it("relie les groupes par nom normalisé ou alias, jamais aux tirages FR", () => {
    expect(setCodeForGroup("Welcome to Night City - Retail", sets)).toBe("welcometonightcityretail");
    expect(setCodeForGroup("Night City Brawl Season 1", sets)).toBe("nightcitybrawls1");
    expect(setCodeForGroup("Edgerunners: Burn Bright", sets)).toBeNull();
  });
});

describe("matchTcgplayerPrices", () => {
  const group = "Welcome to Night City - Retail";
  const products = [
    toTcgProduct({ productId: 10, name: "(Don't Fear) The Reaper", extendedData: number("098") }, group),
    toTcgProduct({ productId: 11, name: "Judy Alvarez - Braindance Maestro (Epic)", extendedData: number("108") }, group),
    toTcgProduct({ productId: 12, name: "Welcome to Night City - Retail Booster Box", extendedData: [] }, group),
    toTcgProduct({ productId: 13, name: "Unknown Card", extendedData: number("150") }, group),
    toTcgProduct({ productId: 14, name: "Mystery", extendedData: number("001") }, "Edgerunners: Burn Bright"),
  ];
  const prices = new Map([[10, 0.92], [11, 4.5], [12, 103.36], [13, 1], [14, 2]]);

  it("associe par extension, numéro et nom (rareté de fin de nom ignorée)", () => {
    const report = matchTcgplayerPrices(products, prices, sets, printings);
    expect(report.assignments).toEqual([
      { printingId: "reaper", amount: "0.92", productId: 10 },
      { printingId: "judy", amount: "4.50", productId: 11 },
    ]);
  });

  it("ignore les produits scellés, les cartes inconnues et les groupes inconnus", () => {
    const report = matchTcgplayerPrices(products, prices, sets, printings);
    expect(report.pricedProducts).toBe(4);
    expect(report.unknownGroups).toEqual(["Edgerunners: Burn Bright"]);
    expect(report.unmatchedSamples).toEqual([`${group} #150 Unknown Card`]);
  });
});

describe("parseEcbCsv", () => {
  it("lit devise, jour et taux, et ignore les jours sans valeur", () => {
    const csv = [
      "KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE,OBS_STATUS,TITLE",
      'EXR.D.GBP.EUR.SP00.A,D,GBP,EUR,SP00,A,2026-12-10,0.83418,A,"Pound sterling/Euro, 2.15 pm"',
      "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-12-10,1.1702,A,x",
      "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-12-11,,A,x",
    ].join("\n");
    expect(parseEcbCsv(csv)).toEqual([
      { currency: "GBP", day: "2026-12-10", rate: 0.83418 },
      { currency: "USD", day: "2026-12-10", rate: 1.1702 },
    ]);
  });

  it("refuse un CSV sans les colonnes attendues", () => {
    expect(() => parseEcbCsv("A,B\n1,2")).toThrow();
  });
});
