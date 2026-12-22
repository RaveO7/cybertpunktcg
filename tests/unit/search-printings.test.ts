import { describe, expect, it } from "vitest";
import { searchPrintings } from "@/lib/cards/search";
import { SEALED_SET_PREFIX } from "@/lib/reference-data";
import type { CardDTO, PrintingDTO } from "@/lib/types";

const card = (id: string, name: string) => ({ id, name, canonicalName: name, subname: null, rulesText: null, tags: [], keywords: [] }) as unknown as CardDTO;
const printing = (id: string, cardId: string, setCode: string, collectorNumber: string) =>
  ({ id, cardId, setCode, setName: setCode, collectorNumber, localizedName: null, printedRulesText: null }) as unknown as PrintingDTO;

const cards = new Map([card("alt", "Alt Cunningham"), card("rogue", "Rogue Amendiares")].map((entry) => [entry.id, entry]));

describe("searchPrintings", () => {
  const printings = [printing("a1", "alt", "main", "010"), printing("r1", "rogue", "main", "020"), printing("orphan", "absent", "main", "010")];

  it("trouve par nom ou par numéro, sans tirage dont la carte manque", () => {
    expect(searchPrintings(printings, cards, "rogue").map(({ id }) => id)).toEqual(["r1"]);
    expect(searchPrintings(printings, cards, "010").map(({ id }) => id)).toEqual(["a1"]);
  });

  it("attend deux caractères et écarte les produits scellés", () => {
    expect(searchPrintings(printings, cards, "r")).toEqual([]);
    expect(searchPrintings([printing("box", "alt", `${SEALED_SET_PREFIX}main`, "001")], cards, "alt")).toEqual([]);
  });
});
