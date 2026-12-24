import { describe, expect, it } from "vitest";
import { lotLines } from "@/components/evaluation/lot-lines";
import { possibleTrades } from "@/lib/cards/trade";
import type { CollectionItemDTO, PrintingDTO } from "@/lib/types";

const printing = (id: string, cardId: string) => ({ id, cardId, setName: "Set", collectorNumber: id }) as PrintingDTO;
const line = (id: string, printingId: string, quantity: number) => ({ id, printingId, quantity }) as CollectionItemDTO;
// a1 et a2 : deux versions de la même carte.
const printings = [printing("a1", "a"), printing("a2", "a"), printing("b1", "b"), printing("c1", "c")];
const ids = (cards: { printing: PrintingDTO }[]) => cards.map((card) => card.printing.id);

describe("possibleTrades", () => {
  it("propose les doubles des cartes qui manquent, dans les deux sens", () => {
    const trades = possibleTrades({
      mine: [line("m1", "a1", 3), line("m2", "c1", 1)],
      theirs: [line("t1", "b1", 1), line("t2", "b1", 1), line("t3", "c1", 2)],
      printings,
      wishes: new Set(),
    });
    // b1 en double sur deux lignes ; c1 déjà possédée.
    expect(trades?.forMe).toEqual([{ printing: printings[2], spare: 1, wished: false }]);
    expect(trades?.forThem).toEqual([{ printing: printings[0], spare: 2, wished: false }]);
  });

  it("un exemplaire unique n'est jamais proposé, même souhaité", () => {
    const trades = possibleTrades({ mine: [], theirs: [line("t1", "b1", 1)], printings, wishes: new Set(["b1"]) });
    expect(trades?.forMe).toEqual([]);
  });

  it("autre version d'une carte possédée : seulement si elle est souhaitée, et en premier", () => {
    const input = { mine: [line("m1", "a1", 1)], theirs: [line("t1", "a2", 2), line("t2", "b1", 2)], printings };
    expect(ids(possibleTrades({ ...input, wishes: new Set() })?.forMe ?? [])).toEqual(["b1"]);
    expect(ids(possibleTrades({ ...input, wishes: new Set(["a2"]) })?.forMe ?? [])).toEqual(["a2", "b1"]);
  });

  it("rien sur son propre classeur", () => {
    const own = [line("m1", "a1", 3)];
    expect(possibleTrades({ mine: own, theirs: own, printings, wishes: new Set() })).toBeNull();
  });
});

describe("lotLines", () => {
  it("regroupe les exemplaires d'une même impression", () => {
    const cards = [printings[0], printings[2], printings[0]].map((entry) => ({ printing: entry }));
    expect(lotLines(cards)).toEqual([
      { printingId: "a1", quantity: 2 },
      { printingId: "b1", quantity: 1 },
    ]);
  });
});
