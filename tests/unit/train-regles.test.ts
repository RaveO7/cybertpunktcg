import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { aEmbarquer, attribuer, importsRelatifs, role } from "../../scripts/train-regles.mjs";

describe("rôle d'une session qui livre", () => {
  const train = (etat: string, pid: number | null) => ({ etat, conducteur: { pid } });

  it("devient conductrice sans train en cours", () => {
    assert.equal(role({ trains: [train("termine", 1)], estVivant: () => true, pidCourant: 7 }).role, "conducteur");
  });

  it("s'arrête quand un conducteur vivant conduit, même lentement", () => {
    assert.equal(role({ trains: [train("verifie", 42)], estVivant: () => true, pidCourant: 7 }).role, "passager");
  });

  it("laisse la session conductrice continuer son propre train", () => {
    const r = role({ trains: [train("verifie", 42)], estVivant: () => true, pidCourant: 42 });
    assert.equal(r.role, "conducteur");
    assert.equal(r.train?.etat, "verifie");
  });

  it("reprend le train d'un conducteur dont la session est fermée", () => {
    assert.equal(role({ trains: [train("pr", 42)], estVivant: () => false, pidCourant: 7 }).role, "reprise");
  });
});

describe("tâches à embarquer", () => {
  it("écarte les tâches mises de côté et celles modifiées depuis « pret »", () => {
    const file = [
      { branche: "a", sha: "1", statut: "pret" },
      { branche: "b", sha: "2", statut: "pret" },
      { branche: "c", sha: "3", statut: "de-cote" },
    ];
    const { embarquees, ignorees } = aEmbarquer(file, (b: string) => ({ a: "1", b: "9", c: "3" })[b]);
    assert.deepEqual(embarquees.map((e) => e.branche), ["a"]);
    assert.deepEqual(ignorees.map((e) => e.branche), ["b", "c"]);
  });
});

describe("attribution d'un échec au wagon fautif", () => {
  const specsConnues = ["decks", "deck-view", "sweep", "collection", "offline-sync"];
  const wagons = [
    { branche: "feat/decks", fichiers: ["src/components/decks/DeckEditor.tsx"] },
    { branche: "fix/collection", fichiers: ["src/lib/collection/service.ts"] },
    { branche: "docs/x", fichiers: ["docs/livraison.md"] },
  ];
  const importsDe = (fichier: string) => (fichier === "tests/db/collection.test.ts" ? ["src/lib/collection/service"] : []);

  it("désigne le seul wagon qui sélectionne la spec, sans rejeu", () => {
    const { fautifs, ambigus } = attribuer({ echecs: { e2e: [{ spec: "decks", test: "un deck supprimé ne revient pas" }], vitest: [] }, wagons, specsConnues, importsDe });
    assert.deepEqual([...fautifs.keys()], ["feat/decks"]);
    assert.equal(ambigus.length, 0);
  });

  it("désigne le wagon qui modifie un fichier importé par le test Vitest", () => {
    const { fautifs } = attribuer({ echecs: { e2e: [], vitest: [{ fichier: "tests/db/collection.test.ts", test: "ajout groupé" }] }, wagons, specsConnues, importsDe });
    assert.deepEqual([...fautifs.keys()], ["fix/collection"]);
  });

  it("rend ambigu un échec qu'aucun wagon ne sélectionne (rejeu sur tous)", () => {
    const { fautifs, ambigus } = attribuer({ echecs: { e2e: [{ spec: "theme", test: "x" }], vitest: [] }, wagons, specsConnues, importsDe });
    assert.equal(fautifs.size, 0);
    assert.deepEqual(ambigus[0].candidats, ["feat/decks", "fix/collection", "docs/x"]);
  });

  it("rend ambigu un échec sélectionné par plusieurs wagons (rejeu sur eux seuls)", () => {
    const deux = [...wagons, { branche: "fix/sweep", fichiers: ["src/components/decks/DeckCard.tsx"] }];
    const { ambigus } = attribuer({ echecs: { e2e: [{ spec: "decks", test: "x" }], vitest: [] }, wagons: deux, specsConnues, importsDe });
    assert.deepEqual(ambigus[0].candidats, ["feat/decks", "fix/sweep"]);
  });
});

describe("imports d'un fichier de test", () => {
  it("résout les alias @/ et les chemins relatifs", () => {
    const contenu = `import { a } from "@/lib/deck-rules";\nimport { b } from "../../scripts/verify-registre.mjs";\nimport assert from "node:assert";`;
    assert.deepEqual(importsRelatifs("tests/unit/x.test.ts", contenu), ["src/lib/deck-rules", "scripts/verify-registre"]);
  });
});
