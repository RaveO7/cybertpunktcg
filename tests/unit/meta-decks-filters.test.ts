import { describe, expect, it } from "vitest";
import { colorKey, keyColors, matchesMetaFilter, metaFacets } from "@/lib/meta-decks/filters";

const legend = (name: string, color: string | null) => ({ name, color });

const smasherRry = [legend("Adam Smasher", "Red"), legend("Jackie Welles", "Yellow"), legend("Goro Takemura", "Red")];
const jackieBgy = [legend("Jackie Welles", "Yellow"), legend("Panam Palmer", "Blue"), legend("Judy Alvarez", "Green")];

describe("filtres des decks méta", () => {
  it("clé de couleurs : lettres triées dans l'ordre du jeu, quel que soit l'ordre des Legends", () => {
    expect(colorKey(smasherRry)).toBe("rry");
    expect(colorKey([...smasherRry].reverse())).toBe("rry");
    expect(colorKey(jackieBgy)).toBe("bgy");
    expect(colorKey([legend("X", null), legend("Y", "Red")])).toBe("");
    expect(keyColors("rry")).toEqual(["Red", "Red", "Yellow"]);
  });

  it("couleurs exactes, Legend par nom, les deux combinés", () => {
    expect(matchesMetaFilter(smasherRry, { colors: "rry", legend: null })).toBe(true);
    expect(matchesMetaFilter(jackieBgy, { colors: "rry", legend: null })).toBe(false);
    // « ry » n'est pas « rry » : la combinaison doit être exacte.
    expect(matchesMetaFilter(smasherRry, { colors: "ry", legend: null })).toBe(false);
    expect(matchesMetaFilter(smasherRry, { colors: null, legend: "Adam Smasher" })).toBe(true);
    expect(matchesMetaFilter(jackieBgy, { colors: null, legend: "Adam Smasher" })).toBe(false);
    expect(matchesMetaFilter(jackieBgy, { colors: "rry", legend: "Jackie Welles" })).toBe(false);
    expect(matchesMetaFilter(smasherRry, { colors: "rry", legend: "Jackie Welles" })).toBe(true);
    expect(matchesMetaFilter(jackieBgy, { colors: null, legend: null })).toBe(true);
  });

  it("choix proposés : combinaisons par fréquence, Legends par nom avec leur nombre de decks", () => {
    const facets = metaFacets([smasherRry, smasherRry, jackieBgy]);
    expect(facets.colors).toEqual([
      { key: "rry", count: 2 },
      { key: "bgy", count: 1 },
    ]);
    expect(facets.legends.find((entry) => entry.name === "Jackie Welles")).toEqual({ name: "Jackie Welles", count: 3 });
    expect(facets.legends.map((entry) => entry.name)).toEqual([...facets.legends.map((entry) => entry.name)].sort((a, b) => a.localeCompare(b)));
  });
});
