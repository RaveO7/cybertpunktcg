import { describe, expect, it } from "vitest";
import { chartTicks } from "../../src/lib/admin-stats/chart-scale";
import { filtersFromParams, writeFilters } from "../../src/lib/admin-stats/filters";

describe("chartTicks", () => {
  it("garde des graduations entières pour les petits nombres", () => {
    expect(chartTicks(0)).toEqual([0, 1]);
    expect(chartTicks(3)).toEqual([0, 1, 2, 3]);
    expect(chartTicks(7)).toEqual([0, 2, 4, 6, 8]);
  });

  it("arrondit les grands nombres à un pas rond qui couvre le maximum", () => {
    expect(chartTicks(137)).toEqual([0, 50, 100, 150]);
    expect(chartTicks(90)).toEqual([0, 25, 50, 75, 100]);
    expect(chartTicks(1000)).toEqual([0, 250, 500, 750, 1000]);
  });
});

describe("filtres d'audience dans l'adresse", () => {
  it("lit les filtres connus, ignore les vides et les autres paramètres", () => {
    expect(filtersFromParams(new URLSearchParams("jours=7&country=FR&path=&device=mobile&x=1"))).toEqual({ country: "FR", device: "mobile" });
  });

  it("écrit les filtres sans toucher aux autres paramètres", () => {
    const params = writeFilters(new URLSearchParams("jours=7&country=FR"), { path: "/cartes" });
    expect(params.toString()).toBe("jours=7&path=%2Fcartes");
  });
});
