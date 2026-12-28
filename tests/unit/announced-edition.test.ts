import { describe, expect, it } from "vitest";
import { announcedEdition } from "@/lib/listing/announced-edition";

describe("announcedEdition", () => {
  it.each([
    ["Set complet EPIC RARE CYBERPUNK tcg beta 12 cartes", "beta"],
    ["Gros Lot de cartes Cyberpunk TCG bêta", "beta"],
    ["Adam Smasher β001", "beta"],
    ["Starter Retail SD01", "retail"],
    ["Kit Alpha Cyberpunk", "alpha"],
    ["Lot beta et retail", null],
    ["Lot alphabétique de 10 cartes", null],
    ["Lot de 2 secrets rares Cyberpunk 2077 TCG", null],
  ])("%s → %s", (title, edition) => {
    expect(announcedEdition(title)).toBe(edition);
  });
});
