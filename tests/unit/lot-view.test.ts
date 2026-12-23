import { describe, expect, it } from "vitest";
import { DEFAULT_LOT_VIEW, lotSort, type LotView, viewLot } from "@/components/evaluation/lot-view";
import type { CardDTO, PrintingDTO } from "@/lib/types";

const card = (id: string, name: string) => ({ id, name, canonicalName: name, subname: null, rulesText: null, tags: [], keywords: [] }) as unknown as CardDTO;
const printing = (id: string, collectorNumber: string, marketPrice: string | null) =>
  ({ id, cardId: id, setCode: "main", setName: "Main", collectorNumber, marketPrice, localizedName: null, printedRulesText: null }) as unknown as PrintingDTO;

const cards = new Map([card("alt", "Alt Cunningham"), card("rogue", "Rogue Amendiares"), card("v", "Vagabond")].map((entry) => [entry.id, entry]));
const alt = printing("alt", "010", "5");
const rogue = printing("rogue", "020", "50");
const v = printing("v", "003", null);
/** Alt en deux exemplaires, possédée. */
const lot = [
  { id: "1", printing: alt },
  { id: "2", printing: v },
  { id: "3", printing: rogue },
  { id: "4", printing: alt },
];
const view = (change: Partial<LotView>) => viewLot(lot, { ...DEFAULT_LOT_VIEW, ...change }, { sets: [] }, cards, new Map([["alt", { qty: 1, conditions: [] }]])).map(({ id }) => id);

describe("viewLot", () => {
  it("montre d'abord les plus chères, sans prix en dernier, exemplaires d'une carte à la suite", () => {
    expect(view({})).toEqual(["3", "1", "4", "2"]);
  });

  it("trie par numéro dans les deux sens", () => {
    expect(view({ sort: "number-asc" })).toEqual(["2", "1", "4", "3"]);
    expect(view({ sort: "number-desc" })).toEqual(["3", "1", "4", "2"]);
  });

  it("cherche par nom ou par numéro, et écarte les cartes possédées", () => {
    expect(view({ query: "alt" })).toEqual(["1", "4"]);
    expect(view({ query: "20" })).toEqual(["3"]);
    expect(view({ onlyNotOwned: true })).toEqual(["3", "2"]);
  });
});

describe("lotSort", () => {
  it("numéro et nom commencent en croissant ; la flèche peut ensuite les inverser", () => {
    expect(lotSort("price-desc", "number-desc")).toBe("number-asc");
    expect(lotSort("price-desc", "name-desc")).toBe("name-asc");
    expect(lotSort("number-asc", "number-desc")).toBe("number-desc");
    expect(lotSort("number-asc", "price-desc")).toBe("price-desc");
  });
});
