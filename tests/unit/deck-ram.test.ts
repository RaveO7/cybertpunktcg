import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { matchesRam, ramValues } from "../../src/lib/deck-ram";

describe("filtre RAM de l'éditeur de deck", () => {
  it("propose les valeurs de RAM présentes, sans doublon, triées", () => {
    assert.deepEqual(ramValues([{ ram: 3 }, { ram: null }, { ram: 1 }, { ram: 3 }, { ram: 0 }]), [0, 1, 3]);
  });

  it("garde toutes les cartes sans valeur choisie", () => {
    assert.equal(matchesRam({ ram: 4 }, []), true);
    assert.equal(matchesRam({ ram: null }, []), true);
  });

  it("ne garde que les cartes dont la RAM est choisie", () => {
    assert.equal(matchesRam({ ram: 2 }, [1, 2]), true);
    assert.equal(matchesRam({ ram: 3 }, [1, 2]), false);
    assert.equal(matchesRam({ ram: null }, [1, 2]), false);
  });
});
