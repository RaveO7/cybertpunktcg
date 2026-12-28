/** − de la grille : quels exemplaires partent, et quand c'est à l'utilisateur de choisir. */
import { describe, expect, it } from "vitest";
import { planRemoval } from "@/lib/cards/quick-quantity";
import type { CollectionItemDTO } from "@/lib/types";

function line(id: string, quantity: number, fields: Partial<CollectionItemDTO> = {}) {
  return { id, printingId: "p", conditionCode: "NM", quantity, notes: null, purchasePrice: null, purchaseCurrency: null, purchasedAt: null, ...fields } as CollectionItemDTO;
}
const plan = (lines: CollectionItemDTO[], count: number) =>
  planRemoval(lines, "NM", count)?.map(({ line: { id }, count: taken }) => [id, taken]) ?? null;

describe("planRemoval", () => {
  it("retire d'abord les exemplaires sans détail, état par défaut en premier", () => {
    const lines = [line("prix", 1, { purchasePrice: "5.00" }), line("ex", 1, { conditionCode: "EX" }), line("nm", 2)];
    expect(plan(lines, 1)).toEqual([["nm", 1]]);
    expect(plan(lines, 3)).toEqual([["nm", 2], ["ex", 1]]);
    expect(plan(lines, 4)).toEqual([["nm", 2], ["ex", 1], ["prix", 1]]);
  });

  it("une seule ligne détaillée : pas d'ambiguïté", () => {
    expect(plan([line("date", 2, { purchasedAt: "2026-01-01" })], 1)).toEqual([["date", 1]]);
  });

  it("plusieurs achats différents, ou pas assez d'exemplaires : au choix de l'utilisateur", () => {
    const purchases = [line("a", 1, { purchasePrice: "5.00" }), line("b", 1, { purchasePrice: "9.00" })];
    expect(plan(purchases, 1)).toBeNull();
    expect(plan([line("nm", 1), ...purchases], 1)).toEqual([["nm", 1]]);
    expect(plan([line("nm", 1), ...purchases], 2)).toBeNull();
    expect(plan([line("nm", 1)], 2)).toBeNull();
  });
});
