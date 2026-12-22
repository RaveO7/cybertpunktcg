import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { instablesPlaywright } from "../../scripts/rapports-tests.mjs";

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
            specs: [{ title: "voir un deck partagé", file: "decks.spec.ts", tests: [{ projectName: "desktop-chrome", status: "flaky" }] }],
          },
        ],
      },
    ],
  };

  it("liste les tests passés seulement à la relance, avec leur describe et leur appareil", () => {
    assert.deepEqual(instablesPlaywright(rapport), [
      { test: "créer un deck [iphone]", fichier: "tests/e2e/decks.spec.ts" },
      { test: "visiteur › voir un deck partagé [desktop-chrome]", fichier: "tests/e2e/decks.spec.ts" },
    ]);
  });

  it("rapport vide (Playwright arrêté avant d'écrire) : rien", () => {
    assert.deepEqual(instablesPlaywright({ suites: [] }), []);
  });
});
