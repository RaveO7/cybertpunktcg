import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "vitest";
import { extrairePlaywright, extraireVitest } from "../../scripts/rapports-tests.mjs";

describe("rapport Playwright", () => {
  // Forme du reporter json : fichier → describe → specs → un test par projet (appareil).
  const rapport = {
    suites: [
      {
        title: "decks.spec.ts",
        file: "decks.spec.ts",
        specs: [{ title: "créer un deck", file: "decks.spec.ts", tests: [{ projectName: "pixel", status: "expected" }, { projectName: "iphone", status: "flaky" }] }],
        suites: [
          {
            title: "visiteur",
            file: "decks.spec.ts",
            specs: [{ title: "voir un deck partagé", file: "decks.spec.ts", tests: [{ projectName: "desktop-chrome", status: "unexpected" }] }],
          },
        ],
      },
    ],
  };

  it("sépare échecs définitifs et tests passés à la relance", () => {
    const { echecs, instables } = extrairePlaywright(rapport);
    assert.deepEqual(echecs, [{ spec: "decks", fichier: "tests/e2e/decks.spec.ts", test: "visiteur › voir un deck partagé", appareil: "desktop-chrome" }]);
    assert.deepEqual(instables, [{ test: "créer un deck [iphone]", fichier: "tests/e2e/decks.spec.ts" }]);
  });

  it("rapport vide (Playwright arrêté avant d'écrire) : rien", () => {
    assert.deepEqual(extrairePlaywright({ suites: [] }), { echecs: [], instables: [] });
  });
});

describe("rapport Vitest", () => {
  const racine = path.resolve("C:/projet");

  it("liste les assertions en échec et les fichiers qui ne chargent pas", () => {
    const rapport = {
      testResults: [
        { name: path.join(racine, "tests/unit/a.test.ts"), status: "failed", assertionResults: [{ status: "passed", fullName: "a ok" }, { status: "failed", fullName: "a casse" }] },
        { name: path.join(racine, "tests/unit/b.test.ts"), status: "failed", assertionResults: [] },
        { name: path.join(racine, "tests/unit/c.test.ts"), status: "passed", assertionResults: [{ status: "passed", fullName: "c ok" }] },
      ],
    };
    assert.deepEqual(extraireVitest(rapport, racine), [
      { fichier: "tests/unit/a.test.ts", test: "a casse" },
      { fichier: "tests/unit/b.test.ts", test: "(chargement du fichier)" },
    ]);
  });
});
