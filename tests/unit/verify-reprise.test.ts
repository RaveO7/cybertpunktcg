import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "vitest";
import {
  avecEtape,
  avecPasse,
  avecPlan,
  cellulesARejouer,
  empreinteE2e,
  empreinteEtape,
  etapeReussie,
  lancementsE2e,
  lireReprise,
  messageSaut,
  modifierReprise,
  purger,
  sansArbre,
  VALIDITE_MS,
} from "../../scripts/verify-reprise.mjs";

const APPAREILS = ["iphone", "pixel", "desktop-chrome", "desktop-safari"];
const projets = APPAREILS.flatMap((a) => [a, `${a}-serie`]);
const base = { arbre: "arbre1", lockfile: "lock1", nom: "typecheck", commande: "npx tsc --noEmit" };
const T0 = Date.parse("2026-12-21T22:07:00.000Z");

describe("reprise : étapes", () => {
  it("une étape réussie est sautée si l'empreinte est identique et récente", () => {
    const empreinte = empreinteEtape(base);
    const etat = avecEtape({}, "arbre1", "typecheck", empreinte, new Date(T0).toISOString());
    assert.equal(etapeReussie(etat, "arbre1", "typecheck", empreinte, T0 + 60_000), new Date(T0).toISOString());
  });

  it("l'empreinte change avec l'arbre, le lockfile, l'étape ou la commande", () => {
    const reference = empreinteEtape(base);
    for (const variante of [{ arbre: "arbre2" }, { lockfile: "lock2" }, { nom: "lint" }, { commande: "npx eslint a.ts" }]) {
      assert.notEqual(empreinteEtape({ ...base, ...variante }), reference);
    }
  });

  it("une étape réussie sur un autre code, ou avec une autre empreinte, n'est jamais reprise", () => {
    const etat = avecEtape({}, "arbre1", "typecheck", empreinteEtape(base), new Date(T0).toISOString());
    assert.equal(etapeReussie(etat, "arbre2", "typecheck", empreinteEtape({ ...base, arbre: "arbre2" }), T0), null);
    assert.equal(etapeReussie(etat, "arbre1", "typecheck", empreinteEtape({ ...base, lockfile: "lock2" }), T0), null);
    assert.equal(etapeReussie(etat, "arbre1", "lint", empreinteEtape({ ...base, nom: "lint" }), T0), null);
  });

  it("une réussite de plus de 24 h est périmée", () => {
    const empreinte = empreinteEtape(base);
    const etat = avecEtape({}, "arbre1", "typecheck", empreinte, new Date(T0).toISOString());
    assert.ok(etapeReussie(etat, "arbre1", "typecheck", empreinte, T0 + VALIDITE_MS - 1));
    assert.equal(etapeReussie(etat, "arbre1", "typecheck", empreinte, T0 + VALIDITE_MS), null);
  });

  it("sans réussite enregistrée, rien n'est sauté", () => {
    assert.equal(etapeReussie({}, "arbre1", "typecheck", empreinteEtape(base), T0), null);
  });

  it("le message dit l'étape et l'heure", () => {
    assert.match(messageSaut("typecheck", new Date(T0).toISOString()), /^✓ typecheck déjà réussi à \d{2}:\d{2}, sauté$/);
  });
});

describe("reprise : e2e par spec × appareil", () => {
  const specs = ["decks", "cards"];
  const empreinte = empreinteE2e({ arbre: "arbre1", lockfile: "lock1" });
  const rejouer = (etat: object, maintenant = T0) => cellulesARejouer(etat, "arbre1", specs, projets, empreinte, maintenant);

  /** Planifie tous les couples (1 test chacun, 0 pour les « -serie ») et fait réussir ceux de `reussis`. */
  const etatApres = (reussis: string[]) => {
    const totaux = Object.fromEntries(specs.flatMap((s) => projets.map((p) => [`${s}@${p}`, p.endsWith("-serie") ? 0 : 1])));
    let etat = avecPlan({}, "arbre1", totaux, empreinte, T0);
    for (const cle of reussis) etat = avecPasse(etat, "arbre1", cle, T0);
    return etat;
  };

  it("sans rien d'enregistré, tous les couples sont à rejouer en un seul lancement", () => {
    const restantes = rejouer({});
    assert.equal(restantes.length, specs.length * projets.length);
    assert.deepEqual(lancementsE2e(restantes, specs, projets), [{ projets, specs, sansDependances: false }]);
  });

  it("un couple sans test est terminé d'office, un couple incomplet est rejoué", () => {
    const restantes = rejouer(etatApres(["decks@iphone"]));
    assert.deepEqual(restantes.map((r) => `${r.spec}@${r.projet}`).sort(), [
      "cards@desktop-chrome", "cards@desktop-safari", "cards@iphone", "cards@pixel",
      "decks@desktop-chrome", "decks@desktop-safari", "decks@pixel",
    ]);
  });

  it("tout réussi : rien à rejouer", () => {
    const tous = specs.flatMap((s) => APPAREILS.map((a) => `${s}@${a}`));
    assert.deepEqual(rejouer(etatApres(tous)), []);
    assert.deepEqual(lancementsE2e([], specs, projets), []);
  });

  it("un test de plus à réussir dans un couple le laisse à rejouer", () => {
    let etat = avecPlan({}, "arbre1", { "decks@iphone": 2 }, empreinte, T0);
    etat = avecPasse(etat, "arbre1", "decks@iphone", T0);
    assert.ok(cellulesARejouer(etat, "arbre1", ["decks"], ["iphone"], empreinte, T0).length === 1);
    etat = avecPasse(etat, "arbre1", "decks@iphone", T0);
    assert.equal(cellulesARejouer(etat, "arbre1", ["decks"], ["iphone"], empreinte, T0).length, 0);
  });

  it("un couple rejoué repart de zéro (échec cette fois : plus « réussi »)", () => {
    const termine = etatApres(specs.flatMap((s) => APPAREILS.map((a) => `${s}@${a}`)));
    const rejoue = avecPlan(termine, "arbre1", { "decks@iphone": 1 }, empreinte, T0);
    assert.equal(cellulesARejouer(rejoue, "arbre1", ["decks"], ["iphone"], empreinte, T0).length, 1);
  });

  it("empreinte différente ou résultat de plus de 24 h : tout est rejoué", () => {
    const tous = specs.flatMap((s) => APPAREILS.map((a) => `${s}@${a}`));
    const etat = etatApres(tous);
    assert.equal(cellulesARejouer(etat, "arbre1", specs, projets, empreinteE2e({ arbre: "arbre1", lockfile: "lock2" }), T0).length, 16);
    assert.equal(rejouer(etat, T0 + VALIDITE_MS).length, 16);
  });

  it("reprise partielle : appareils parallèles restants d'abord, puis chaque « -serie » restant, sans dépendances", () => {
    const restantes = [
      { spec: "decks", projet: "pixel" },
      { spec: "cards", projet: "desktop-safari" },
      { spec: "cards", projet: "pixel-serie" },
      { spec: "cards", projet: "iphone-serie" },
    ];
    assert.deepEqual(lancementsE2e(restantes, specs, projets), [
      { projets: ["pixel", "desktop-safari"], specs: ["decks", "cards"], sansDependances: true },
      { projets: ["iphone-serie"], specs: ["cards"], sansDependances: true },
      { projets: ["pixel-serie"], specs: ["cards"], sansDependances: true },
    ]);
  });
});

describe("reprise : fichier d'état", () => {
  let dossier: string;
  beforeEach(() => {
    dossier = mkdtempSync(path.join(os.tmpdir(), "reprise-test-"));
  });
  afterEach(() => rmSync(dossier, { recursive: true, force: true }));

  it("écrit et relit l'état ; un arbre se supprime", () => {
    modifierReprise(dossier, (etat: object) => avecEtape(etat, "arbre1", "typecheck", "e1"));
    modifierReprise(dossier, (etat: object) => avecEtape(etat, "arbre2", "lint", "e2"));
    assert.deepEqual(Object.keys(lireReprise(dossier)).sort(), ["arbre1", "arbre2"]);
    modifierReprise(dossier, (etat: object) => sansArbre(etat, "arbre1"));
    assert.deepEqual(Object.keys(lireReprise(dossier)), ["arbre2"]);
  });

  it("purge les arbres périmés et plafonne le nombre d'arbres", () => {
    const ancien = avecEtape({}, "vieux", "typecheck", "e", new Date(T0 - VALIDITE_MS - 1).toISOString());
    const recent = avecEtape(ancien, "recent", "typecheck", "e", new Date(T0).toISOString());
    assert.deepEqual(Object.keys(purger(recent, T0)), ["recent"]);
    let beaucoup = {};
    for (let i = 0; i < 30; i++) beaucoup = avecEtape(beaucoup, `a${i}`, "typecheck", "e", new Date(T0 + i).toISOString());
    assert.equal(Object.keys(purger(beaucoup, T0 + 100)).length, 20);
  });

  it("un fichier absent ou abîmé donne un état vide", () => {
    assert.deepEqual(lireReprise(dossier), {});
  });
});
