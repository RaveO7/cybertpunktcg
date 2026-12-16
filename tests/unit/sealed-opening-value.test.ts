import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { openingBalance } from "../../src/lib/sealed-opening/value";

const prices: Record<string, number | null> = { rare: 6, common: 0.5, none: null, zero: 0 };
const priceOf = (printingId: string) => prices[printingId] ?? null;

describe("openingBalance : bilan d'une ouverture", () => {
  it("ouverture rentable : coût, valeur et écart", () => {
    const balance = openingBalance(
      { unitCost: "5", currency: "EUR", cards: [{ printingId: "rare", quantity: 1 }, { printingId: "common", quantity: 4 }] },
      priceOf,
    );
    assert.deepEqual(balance, { cost: 5, currency: "EUR", value: 8, unpricedCopies: 0, gap: 3 });
  });

  it("coût inconnu : valeur affichée, pas d'écart", () => {
    const balance = openingBalance({ unitCost: null, currency: null, cards: [{ printingId: "rare", quantity: 1 }] }, priceOf);
    assert.deepEqual(balance, { cost: null, currency: null, value: 6, unpricedCopies: 0, gap: null });
  });

  it("cartes sans prix (absent ou 0) : non comptées et signalées ; aucune cotée = valeur inconnue", () => {
    const partial = openingBalance(
      { unitCost: 5, currency: "EUR", cards: [{ printingId: "rare", quantity: 1 }, { printingId: "none", quantity: 2 }, { printingId: "zero", quantity: 1 }] },
      priceOf,
    );
    assert.equal(partial.value, 6);
    assert.equal(partial.unpricedCopies, 3);
    const unknown = openingBalance({ unitCost: 5, currency: "EUR", cards: [{ printingId: "none", quantity: 1 }] }, priceOf);
    assert.equal(unknown.value, null);
    assert.equal(unknown.gap, null);
    const empty = openingBalance({ unitCost: 5, currency: "EUR", cards: [] }, priceOf);
    assert.deepEqual(empty, { cost: 5, currency: "EUR", value: null, unpricedCopies: 0, gap: null });
  });

  it("coût dans une autre devise : pas d'écart avec une valeur en EUR", () => {
    const balance = openingBalance({ unitCost: "5", currency: "USD", cards: [{ printingId: "rare", quantity: 1 }] }, priceOf);
    assert.equal(balance.currency, "USD");
    assert.equal(balance.gap, null);
  });
});
