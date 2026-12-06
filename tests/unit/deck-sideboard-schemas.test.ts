import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { deckSchema } from "../../src/lib/api-responses";
import { deckPatchSchema } from "../../src/lib/api-schemas/decks";

describe("sideboard dans les schémas des decks", () => {
  it("lit une copie en cache enregistrée avant le sideboard", () => {
    const parsed = deckSchema.parse({ id: "d", name: "Deck", notes: null, cards: [], createdAt: "x", updatedAt: "x" });
    assert.deepEqual(parsed.sideboard, []);
  });

  it("accepte 7 exemplaires, refuse 8 et plus de 3 exemplaires d'une carte", () => {
    const entries = (...quantities: number[]) => quantities.map((quantity, index) => ({ cardId: `c${index}`, quantity }));
    assert.ok(deckPatchSchema.safeParse({ sideboard: entries(3, 3, 1) }).success);
    assert.ok(deckPatchSchema.safeParse({ sideboard: [] }).success);
    assert.ok(!deckPatchSchema.safeParse({ sideboard: entries(3, 3, 2) }).success);
    assert.ok(!deckPatchSchema.safeParse({ sideboard: entries(4) }).success);
  });
});
