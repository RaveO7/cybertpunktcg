import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { apresIteration, lireEtat, type EtatEntrainement } from "../../scripts/simulateur/reseau/autojeu";

const vide: EtatEntrainement = { vocab: ["A", "B"], meilleur: null, iterations: [] };
const it1 = { iteration: 1, echantillons: 120, secondes: 30 };

describe("auto-jeu : décision d'une itération", () => {
  it("adopte le nouveau réseau au-delà de 55 %", () => {
    const e = apresIteration(vide, { ...it1, taux: 0.6 }, "iter-1/modele.json");
    expect(e.meilleur).toBe("iter-1/modele.json");
    expect(e.iterations[0].accepte).toBe(true);
  });

  it("garde le meilleur courant à 55 % ou moins", () => {
    const avant = { ...vide, meilleur: "iter-1/modele.json" };
    const e = apresIteration(avant, { ...it1, iteration: 2, taux: 0.55 }, "iter-2/modele.json");
    expect(e.meilleur).toBe("iter-1/modele.json");
    expect(e.iterations.map((i) => i.accepte)).toEqual([false]);
  });
});

describe("auto-jeu : reprise", () => {
  let dossier = "";
  afterEach(() => rmSync(dossier, { recursive: true, force: true }));

  it("relit l'état écrit après une itération, absent avant la première", () => {
    dossier = mkdtempSync(path.join(tmpdir(), "autojeu-"));
    expect(lireEtat(dossier)).toBeNull();
    const e = apresIteration(vide, { ...it1, taux: 0.7 }, "m.json");
    writeFileSync(path.join(dossier, "etat.json"), JSON.stringify(e));
    expect(lireEtat(dossier)).toEqual(e);
  });
});
