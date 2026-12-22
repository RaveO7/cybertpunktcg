import { describe, expect, it } from "vitest";
import { rankSuggestions } from "@/components/evaluation/rank-suggestions";
import type { PrintingDTO } from "@/lib/types";

const printing = (id: string, cardId: string, language: string) => ({ id, cardId, language }) as PrintingDTO;
const ids = (printings: PrintingDTO[]) => printings.map(({ id }) => id);

describe("rankSuggestions", () => {
  it("garde la carte la plus ressemblante en premier, dans la langue du lot", () => {
    const found = [printing("mox-en", "mox", "en"), printing("jackie-fr", "jackie", "fr"), printing("mox-fr", "mox", "fr")];
    expect(ids(rankSuggestions(found, "fr"))).toEqual(["mox-fr", "mox-en", "jackie-fr"]);
  });

  it("garde l'ordre de ressemblance sans langue connue, six propositions au plus", () => {
    const found = Array.from({ length: 8 }, (_, i) => printing(`p${i}`, `c${i}`, "en"));
    expect(ids(rankSuggestions(found, undefined))).toEqual(["p0", "p1", "p2", "p3", "p4", "p5"]);
  });
});
