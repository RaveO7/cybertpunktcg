import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { fichiersEnDelaiDepasse } from "../../scripts/verify-timeouts.mjs";

const delai = (fichier: string, test: string) =>
  ` FAIL  |unit| ${fichier} > suite > ${test}\nError: Test timed out in 5000ms.\nIf this is a long-running test, pass a timeout value.\n`;

describe("fichiersEnDelaiDepasse", () => {
  it("liste une fois chaque fichier quand tous les échecs sont des délais dépassés", () => {
    const sortie = `RUN v4\n\n${delai("tests/unit/a.test.ts", "un")}\n${delai("tests/unit/a.test.ts", "deux")}\n${delai("tests/db/b.test.ts", "trois")}`;
    assert.deepEqual(fichiersEnDelaiDepasse(sortie), ["tests/unit/a.test.ts", "tests/db/b.test.ts"]);
  });

  it("ne relance rien dès qu'un échec n'est pas un délai dépassé", () => {
    const assertion = " FAIL  |db| tests/db/c.test.ts > prix\nAssertionError: Expected values to be strictly equal:\n";
    assert.deepEqual(fichiersEnDelaiDepasse(`${delai("tests/unit/a.test.ts", "un")}\n${assertion}`), []);
  });

  it("ne relance pas une suite qui n'a pas pu se charger", () => {
    const suite = " FAIL  |unit| tests/unit/d.test.ts [ tests/unit/d.test.ts ]\nTypeError: Cannot read properties of undefined (reading 'config')\n";
    assert.deepEqual(fichiersEnDelaiDepasse(suite), []);
  });

  it("ne relance rien sans échec", () => {
    assert.deepEqual(fichiersEnDelaiDepasse("Test Files  149 passed (149)"), []);
  });
});
