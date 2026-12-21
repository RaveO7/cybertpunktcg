import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { normalizeSearchTerm } from "../../src/lib/audience/usage-event-names";
import { chosenFilterValues } from "../../src/lib/cards/filter-usage";
import { defaultFilters } from "../../src/lib/cards/filters";

describe("normalizeSearchTerm", () => {
  it("met en minuscules, réduit les espaces et tronque à 60 caractères", () => {
    assert.equal(normalizeSearchTerm("  Jonny   SILVERHAND "), "jonny silverhand");
    assert.equal(normalizeSearchTerm("a".repeat(80)).length, 60);
  });
});

describe("chosenFilterValues", () => {
  const defaults = defaultFilters();

  it("ne compte que les valeurs ajoutées aux valeurs par défaut", () => {
    assert.deepEqual(chosenFilterValues(defaults, defaults), []);
    const filters = { ...defaults, colors: ["red", "blue"], rarity: "rare", q: "johnny", sort: "name-asc" as const, page: 3 };
    assert.deepEqual(chosenFilterValues(filters, defaults), ["colors:red", "colors:blue", "rarity:rare"]);
  });

  it("compte une extension ou une langue différente de celle de la page", () => {
    assert.deepEqual(chosenFilterValues({ ...defaults, set: "ALL", language: "fr" }, defaults), ["language:fr", "set:ALL"]);
  });
});
