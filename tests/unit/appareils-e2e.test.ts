import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import { TOUS_APPAREILS, appareilsDepuisEnv, choisirAppareils, couvreTousAppareils } from "../../scripts/appareils-e2e.mjs";
import { aReussi, lireRegistre, noterReussite } from "../../scripts/verify-registre.mjs";

let dossier: string;
beforeEach(() => {
  dossier = mkdtempSync(path.join(os.tmpdir(), "appareils-test-"));
});
afterEach(() => rmSync(dossier, { recursive: true, force: true }));

describe("choix des appareils e2e", () => {
  it("livraison ordinaire (ciblée ou complète choisie par le train) : desktop-chrome et pixel", () => {
    assert.deepEqual(choisirAppareils(), ["desktop-chrome", "pixel"]);
    assert.deepEqual(choisirAppareils({ tousAppareils: false, forcerComplet: false }), ["desktop-chrome", "pixel"]);
  });

  it("--tous-appareils et --complet forcé jouent les quatre", () => {
    assert.deepEqual(choisirAppareils({ tousAppareils: true }), TOUS_APPAREILS);
    assert.deepEqual(choisirAppareils({ forcerComplet: true }), TOUS_APPAREILS);
  });

  it("lit E2E_APPAREILS dans l'ordre de la config, quatre appareils par défaut", () => {
    assert.deepEqual(appareilsDepuisEnv(undefined), TOUS_APPAREILS);
    assert.deepEqual(appareilsDepuisEnv(""), TOUS_APPAREILS);
    assert.deepEqual(appareilsDepuisEnv("desktop-chrome, pixel"), ["pixel", "desktop-chrome"]);
    assert.throws(() => appareilsDepuisEnv("pixel,nokia"), /nokia/);
  });
});

describe("registre et appareils", () => {
  it("une entrée sans liste d'appareils (ancienne) vaut pour les quatre", () => {
    assert.equal(couvreTousAppareils(undefined), true);
    assert.equal(couvreTousAppareils(["pixel", "desktop-chrome"]), false);
    assert.equal(couvreTousAppareils(TOUS_APPAREILS), true);
  });

  it("un code vérifié sur deux appareils n'est pas « tous appareils »", () => {
    noterReussite(dossier, "deux", "train", { mode: "complet", appareils: ["pixel", "desktop-chrome"] });
    noterReussite(dossier, "quatre", "train", { mode: "complet", appareils: TOUS_APPAREILS });
    noterReussite(dossier, "ancien", "train", { mode: "complet" });
    const registre = lireRegistre(dossier);
    assert.equal(aReussi(registre, "deux", "train"), true);
    assert.equal(aReussi(registre, "deux", "train", { tousAppareils: true }), false);
    assert.equal(aReussi(registre, "deux", "rapide", { tousAppareils: true }), true);
    assert.equal(aReussi(registre, "quatre", "train", { tousAppareils: true }), true);
    assert.equal(aReussi(registre, "ancien", "train", { tousAppareils: true }), true);
  });

  it("les appareils joués par des vérifications successives d'un même code s'additionnent", () => {
    noterReussite(dossier, "x", "train", { mode: "complet", appareils: ["pixel", "desktop-chrome"] });
    noterReussite(dossier, "x", "train", { mode: "complet", appareils: ["iphone", "desktop-safari"] });
    assert.equal(aReussi(lireRegistre(dossier), "x", "train", { tousAppareils: true }), true);
  });
});
