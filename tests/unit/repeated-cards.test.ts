import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { repeatedCards } from "../../src/components/evaluation/repeated-cards";

const card = (id: string, photoId: string, printingId: string) => ({ id, photoId, printing: { id: printingId } });

describe("repeatedCards", () => {
  it("garde la photo où la carte apparaît le plus, et ses exemplaires côte à côte", () => {
    const cards = [card("1", "a", "alt"), card("2", "b", "alt"), card("3", "b", "alt"), card("4", "c", "alt"), card("5", "c", "rogue")];
    assert.deepEqual(repeatedCards(cards), ["1", "4"]);
  });

  it("rien en trop : une seule photo par carte", () => {
    assert.deepEqual(repeatedCards([card("1", "a", "alt"), card("2", "a", "alt"), card("3", "b", "rogue")]), []);
  });
});
