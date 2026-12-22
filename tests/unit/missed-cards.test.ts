import { describe, expect, it } from "vitest";
import { insideQuad, type Quad, quadAround, quadCenter } from "@/lib/card-recognition/geometry";
import { findMissedCards } from "@/lib/card-recognition/missed-cards";

/** Case d'un classeur de 3 rangées de 4, cartes de 100 de large. */
const slot = (column: number, row: number) => quadAround({ x: 100 + column * 115, y: 120 + row * 160 }, 100);
const all = [0, 1, 2].flatMap((row) => [0, 1, 2, 3].map((column) => slot(column, row)));

/** Photo sombre où chaque carte est un dégradé : contrastée, mais sans aucun détail net, comme une carte floue. */
function photoOf(cards: Quad[]) {
  const [width, height] = [560, 720];
  const data = new Float32Array(width * height).fill(0.1);
  for (const card of cards) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (insideQuad(card, { x, y })) data[y * width + x] = (x - card[0].x) / 100;
      }
    }
  }
  return { width, height, data };
}

describe("findMissedCards", () => {
  it.each([0, 5])("montre la carte floue de la case %i, sans carte reconnue", (missing) => {
    const missed = findMissedCards(
      all.filter((_, i) => i !== missing),
      photoOf(all),
    );
    expect(missed).toHaveLength(1);
    const center = quadCenter(missed[0]);
    expect(center.x).toBeCloseTo(quadCenter(all[missing]).x);
    expect(center.y).toBeCloseTo(quadCenter(all[missing]).y);
  });

  it("laisse les pochettes vides et le décor autour du classeur", () => {
    const found = all.filter((_, i) => i !== 5);
    const floor = [0, 1, 2, 3].map((column) => slot(column, 3));
    expect(findMissedCards(found, photoOf([...found, ...floor]))).toEqual([]);
  });

  it("ne suppose aucune grille sans cartes voisines", () => {
    expect(findMissedCards([], photoOf(all))).toEqual([]);
    expect(findMissedCards([all[0]], photoOf(all))).toEqual([]);
  });
});
