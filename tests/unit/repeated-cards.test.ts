import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { repeatedCards } from "../../src/components/evaluation/repeated-cards";

const card = (id: string, photoId: string, printingId: string, source = "") => ({ id, photoId, source, printing: { id: printingId } });
const repeats = (cards: ReturnType<typeof card>[]) => Object.fromEntries(repeatedCards(cards));

describe("repeatedCards", () => {
  it("lot entier puis détail : chaque carte de détail renvoie à celle de la première photo", () => {
    assert.deepEqual(repeats([card("1", "a", "alt"), card("2", "a", "rogue"), card("3", "b", "rogue"), card("4", "c", "alt")]), { 3: "2", 4: "1" });
  });

  it("garde la photo où la carte apparaît le plus, et ses exemplaires côte à côte", () => {
    const cards = [card("1", "a", "alt"), card("2", "b", "alt"), card("3", "b", "alt"), card("4", "c", "alt"), card("5", "c", "rogue")];
    assert.deepEqual(repeats(cards), { 1: "2", 4: "2" });
  });

  it("la même carte dans deux annonces compte deux fois", () => {
    assert.deepEqual(repeats([card("1", "a", "alt", "annonce 1"), card("2", "b", "alt", "annonce 2")]), {});
  });
});
