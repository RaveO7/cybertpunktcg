import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cardsToAdd, lotLines } from "../../src/components/evaluation/lot-lines";

const card = (id: string, printingId: string) => ({ id, printing: { id: printingId } });

describe("ajout d'un lot évalué à la collection", () => {
  it("regroupe les exemplaires d'une même impression", () => {
    assert.deepEqual(lotLines([card("1", "a"), card("2", "b"), card("3", "a")]), [
      { printingId: "a", quantity: 2 },
      { printingId: "b", quantity: 1 },
    ]);
  });

  it("n'ajoute pas deux fois une carte déjà ajoutée, même si son identifiant a changé", () => {
    const added = new Map([["a", 1]]);
    assert.deepEqual(cardsToAdd([card("photo", "a"), card("2", "b")], added).map(({ id }) => id), ["2"]);
    assert.deepEqual(cardsToAdd([card("photo", "a"), card("double", "a")], added).map(({ id }) => id), ["double"]);
  });
});
