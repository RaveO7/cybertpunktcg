import { describe, expect, it } from "vitest";
import { lireMode, MODES } from "../../scripts/simulateur/modes";

describe("modes du simulateur", () => {
  it("lit les trois modes", () => {
    for (const m of ["rapide", "normal", "long"] as const) expect(lireMode(m, "guide")).toEqual({ status: "ok", mode: m, volumes: MODES[m] });
  });

  it("sans mode, liste les modes avec leur durée estimée", () => {
    const r = lireMode(undefined, "meilleurDeck");
    expect(r.status).toBe("error");
    if (r.status === "error") {
      expect(r.message).toMatch(/Mode manquant/);
      for (const m of ["rapide", "normal", "long"] as const) expect(r.message).toContain(`--mode ${m}`);
      expect(r.message).toContain(MODES.long.duree.meilleurDeck);
    }
    expect(lireMode("turbo", "guide").status).toBe("error");
  });

  it("le mode rapide se passe de l'IA forte et réduit les volumes", () => {
    expect(MODES.rapide.facteurSimulations).toBeNull();
    expect(MODES.rapide.echelle).toBeLessThan(MODES.normal.echelle);
    expect(MODES.long.matchsPublies).toBeGreaterThan(MODES.normal.matchsPublies);
  });
});
