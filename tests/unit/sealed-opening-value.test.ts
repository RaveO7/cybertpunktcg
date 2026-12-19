import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { openingBalance } from "../../src/lib/sealed-opening/value";

const prices: Record<string, number | null> = { rare: 6, common: 0.5, none: null, zero: 0 };
const priceOf = (printingId: string) => prices[printingId] ?? null;
const EUR = { currency: "EUR" as const, rates: [], day: "2026-12-01" };

describe("openingBalance : bilan d'une ouverture", () => {
  it("ouverture rentable : coût, valeur et écart", () => {
    const balance = openingBalance(
      { unitCost: "5", currency: "EUR", cards: [{ printingId: "rare", quantity: 1 }, { printingId: "common", quantity: 4 }] },
      priceOf,
      EUR,
    );
    assert.deepEqual(balance, { cost: 5, currency: "EUR", value: 8, unpricedCopies: 0, gap: 3 });
  });

  it("coût inconnu : valeur affichée, pas d'écart", () => {
    const balance = openingBalance({ unitCost: null, currency: null, cards: [{ printingId: "rare", quantity: 1 }] }, priceOf, EUR);
    assert.deepEqual(balance, { cost: null, currency: null, value: 6, unpricedCopies: 0, gap: null });
  });

  it("cartes sans prix (absent ou 0) : non comptées et signalées ; aucune cotée = valeur inconnue", () => {
    const partial = openingBalance(
      { unitCost: 5, currency: "EUR", cards: [{ printingId: "rare", quantity: 1 }, { printingId: "none", quantity: 2 }, { printingId: "zero", quantity: 1 }] },
      priceOf,
      EUR,
    );
    assert.equal(partial.value, 6);
    assert.equal(partial.unpricedCopies, 3);
    const unknown = openingBalance({ unitCost: 5, currency: "EUR", cards: [{ printingId: "none", quantity: 1 }] }, priceOf, EUR);
    assert.equal(unknown.value, null);
    assert.equal(unknown.gap, null);
    const empty = openingBalance({ unitCost: 5, currency: "EUR", cards: [] }, priceOf, EUR);
    assert.deepEqual(empty, { cost: 5, currency: "EUR", value: null, unpricedCopies: 0, gap: null });
  });

  it("coût dans une autre devise sans taux : pas d'écart", () => {
    const balance = openingBalance({ unitCost: "5", currency: "USD", cards: [{ printingId: "rare", quantity: 1 }] }, priceOf, EUR);
    assert.equal(balance.currency, "USD");
    assert.equal(balance.gap, null);
  });

  it("coût dans une autre devise : converti au taux du jour de l'ouverture", () => {
    const rates = [{ day: "2026-11-30", usd: 1.25, gbp: 0.8 }];
    const balance = openingBalance(
      { unitCost: "5", currency: "USD", cards: [{ printingId: "rare", quantity: 1 }] },
      priceOf,
      { ...EUR, rates },
    );
    assert.deepEqual(balance, { cost: 4, currency: "EUR", value: 6, unpricedCopies: 0, gap: 2 });
  });
});
