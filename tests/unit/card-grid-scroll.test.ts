/**
 * Grille de la collection en défilement rapide : avance de rendu d'environ 3 000 px et emplacements de cartes
 * dessinés en fond, alignés sur les colonnes et les rangées.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { overscanRows, placeholderBackground } from "../../src/components/VirtualCardGrid";

describe("overscanRows", () => {
  it("rend environ 3 000 px de rangées de chaque côté", () => {
    // Téléphone : rangées d'environ 420 px.
    assert.equal(overscanRows(420), 8);
    assert.equal(overscanRows(600), 5);
  });

  it("garde au moins 4 rangées", () => {
    assert.equal(overscanRows(1200), 4);
  });
});

describe("placeholderBackground", () => {
  it("répète un emplacement par carte : colonne + espace, rangée entière", () => {
    const style = placeholderBackground({ colWidth: 194, gap: 12, rowHeight: 418, gapY: 16 });
    assert.equal(style.backgroundSize, "100% 418px, 206px 100%");
    // L'espace entre deux rangées commence sous la carte (418 - 16).
    assert.match(style.backgroundImage, /transparent 402px, var\(--background\) 402px/);
    assert.match(style.backgroundImage, /var\(--hud-border\) 194px, transparent 194px/);
  });
});
