import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { classifyClick, horizontalShare, isRageClick } from "../../src/lib/audience/clicks";

/** Élément simulé : `closest` répond pour les sélecteurs qui contiennent l'un des motifs donnés. */
function element(...inside: string[]) {
  return { closest: (selector: string) => (inside.some((part) => selector.split(",").includes(part)) ? {} : null) };
}

describe("classifyClick", () => {
  it("reconnaît lien, champ et bouton", () => {
    assert.deepEqual(classifyClick(element("a[href]")), { target: "link", dead: false });
    assert.deepEqual(classifyClick(element("input")), { target: "field", dead: false });
    assert.deepEqual(classifyClick(element("button")), { target: "button", dead: false });
    assert.deepEqual(classifyClick(element("[role=button]")), { target: "button", dead: false });
  });

  it("marque non cliquable un texte simple, pas un élément focalisable", () => {
    assert.deepEqual(classifyClick(element()), { target: "other", dead: true });
    assert.deepEqual(classifyClick(element("[tabindex]:not([tabindex='-1'])")), { target: "other", dead: false });
    assert.deepEqual(classifyClick(element("label")), { target: "other", dead: false });
  });
});

describe("isRageClick", () => {
  it("à partir du troisième clic rapproché en moins d'une seconde", () => {
    const first = { time: 0, x: 100, y: 100 };
    const second = { time: 200, x: 105, y: 102 };
    assert.equal(isRageClick([], first), false);
    assert.equal(isRageClick([first], second), false);
    assert.equal(isRageClick([first, second], { time: 400, x: 110, y: 98 }), true);
  });

  it("pas pour des clics éloignés ou espacés", () => {
    const points = [{ time: 0, x: 0, y: 0 }, { time: 100, x: 0, y: 0 }];
    assert.equal(isRageClick(points, { time: 200, x: 200, y: 0 }), false);
    assert.equal(isRageClick(points, { time: 1500, x: 0, y: 0 }), false);
  });
});

describe("horizontalShare", () => {
  it("donne des millièmes bornés", () => {
    assert.equal(horizontalShare(195, 390), 500);
    assert.equal(horizontalShare(500, 390), 1000);
    assert.equal(horizontalShare(-3, 390), 0);
    assert.equal(horizontalShare(10, 0), 0);
  });
});
