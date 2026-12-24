import { describe, expect, it } from "vitest";
import { matchNumberList } from "@/lib/cards/number-list";
import type { PrintingDTO } from "@/lib/types";

/** Extension de 171 numéros, dont le 5 en deux versions (005a et 005b), comme la Retail. */
const numbers = Array.from({ length: 171 }, (_, i) => String(i + 1).padStart(3, "0")).flatMap((n) => (n === "005" ? ["005a", "005b"] : [n]));
const retail = numbers.map((collectorNumber) => ({ id: collectorNumber, collectorNumber }) as PrintingDTO);
const match = (text: string, printings = retail) => {
  const { ids, unknown } = matchNumberList(text, printings);
  return { ids: [...ids].sort(), unknown };
};

describe("matchNumberList", () => {
  it("lit les numéros dans le message d'un vendeur", () => {
    expect(match("je les ai toutes sauf la 171 170 145 140 139 128")).toEqual({ ids: ["128", "139", "140", "145", "170", "171"], unknown: [] });
  });

  it.each(["171,170;145", "#171 n°170 et 145.", "171/170/145", "171 - 170 - 145", "145-170-171", "- 145\n- 170\n- 171"])("accepte l'écriture « %s »", (text) => {
    expect(match(text)).toEqual({ ids: ["145", "170", "171"], unknown: [] });
  });

  it.each(["168-171", "168 – 171", "de 168 à 171", "168 to 171", "168 bis 171"])("lit la suite « %s »", (text) => {
    expect(match(text)).toEqual({ ids: ["168", "169", "170", "171"], unknown: [] });
  });

  it("prend les deux versions d'un numéro, ou celle demandée", () => {
    expect(match("5").ids).toEqual(["005a", "005b"]);
    expect(match("5b").ids).toEqual(["005b"]);
  });

  it("reconnaît les numéros Beta avec ou sans β", () => {
    const beta = [{ id: "b", collectorNumber: "β128" } as PrintingDTO];
    expect(match("128", beta).ids).toEqual(["b"]);
    expect(match("β128", beta).ids).toEqual(["b"]);
  });

  it("signale les numéros introuvables", () => {
    expect(match("12x2 900 200-210 128")).toEqual({ ids: ["128"], unknown: ["12x2", "900", "200-210"] });
  });

  it("ne trouve rien dans un texte sans numéro", () => {
    expect(match("je les ai toutes")).toEqual({ ids: [], unknown: [] });
  });
});
