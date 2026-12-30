import { describe, expect, it } from "vitest";
import { announcedPrinting } from "@/lib/listing/announced-edition";

describe("announcedPrinting — édition", () => {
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
    expect(announcedPrinting(title).edition).toBe(edition);
  });
});

describe("announcedPrinting — famille", () => {
  it.each([
    ["Carte Promo Cyberpunk TCG - Viktor Vektor B002 Beta Box Topper - Scellée EN", "boxtoppers"],
    ["Box-topper retail scellé", "boxtoppers"],
    ["Carte avant-première Cyberpunk", "prerelease"],
    ["Prerelease promo beta", "prerelease"],
    ["Adam Smasher 229/260 Iconic", null],
  ])("%s → %s", (title, family) => {
    expect(announcedPrinting(title).family).toBe(family);
  });

  it("édition et famille ensemble", () => {
    expect(announcedPrinting("Viktor Vektor B002 Beta Box Topper")).toEqual({ edition: "beta", family: "boxtoppers" });
  });
});
