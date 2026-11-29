import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { plainRules } from "../../src/lib/seo/card-rules-text";

describe("plainRules", () => {
  it("sépare le coût de l'effet par deux-points", () => {
    assert.equal(plainRules("{Quick} 1 €$, {Spend} Give a friendly Unit +1 power."), "Quick 1 €$, Spend: Give a friendly Unit +1 power.");
    assert.equal(plainRules("{Call} Choose one effect.\n{Spend}: Increase a Gig by up to 2."), "Call: Choose one effect. Spend: Increase a Gig by up to 2.");
  });

  it("laisse un mot-clé seul ou au milieu d'une phrase", () => {
    assert.equal(plainRules("{Blocker}\nGive this Unit {Blocker} this turn."), "Blocker Give this Unit Blocker this turn.");
  });

  it("rend null sans texte", () => {
    assert.equal(plainRules(null), null);
    assert.equal(plainRules(""), null);
  });
});
