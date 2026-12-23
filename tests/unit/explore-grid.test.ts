import { describe, expect, it } from "vitest";
import { exploreGrid, ghostCards } from "@/lib/card-recognition/explore-grid";
import { insideQuad, type Quad, quadAround, quadCenter } from "@/lib/card-recognition/geometry";

/** Case d'un classeur ouvert de 3 rangées de 6, reliure au milieu, cartes de 100 de large. */
const slot = (column: number, row: number) => quadAround({ x: 150 + column * 112 + (column > 2 ? 28 : 0), y: 180 + row * 152 }, 100);
const page = [0, 1, 2].flatMap((row) => [0, 1, 2, 3, 4, 5].map((column) => slot(column, row)));
const bottomRow = page.slice(12);

/** Cartes à dessin rayé (jamais reconnues) sur un fond uni ; `empty` : pochettes vides, unies. */
function photoOf(cards: Quad[], { background = 0.1, empty = [] as Quad[] } = {}) {
  const [width, height] = [900, 700];
  const data = new Float32Array(width * height).fill(background);
  const paint = (quad: Quad, light: (x: number, y: number) => number) => {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) if (insideQuad(quad, { x, y })) data[y * width + x] = light(x - quad[0].x, y - quad[0].y);
    }
  };
  for (const quad of empty) paint(quad, () => background + 0.2);
  for (const quad of cards) paint(quad, (x, y) => 0.45 + 0.2 * Math.sin(x / 7) * Math.cos(y / 9));
  return { width, height, data };
}

function expectSame(seen: Quad[], expected: Quad[]) {
  const centers = (quads: Quad[]) => quads.map(quadCenter).sort((a, b) => a.y - b.y || a.x - b.x);
  expect(seen).toHaveLength(expected.length);
  for (const center of centers(expected)) {
    expect(centers(seen).some(({ x, y }) => Math.hypot(x - center.x, y - center.y) < 10)).toBe(true);
  }
}

describe("ghostCards", () => {
  const { x, y } = quadCenter(page[13]);
  const ghost = quadAround({ x: x + 20, y: y - 70 }, 90);

  it("reconnaît une carte sans bords, en travers d'une autre", () => {
    const found = [...page, ghost];
    expect(found.filter(ghostCards(photoOf(page), found))).toEqual([ghost]);
  });

  it("ne juge pas une carte isolée, ni une photo de quelques cartes", () => {
    const alone = quadAround({ x: 700, y: 600 }, 90);
    expect(ghostCards(photoOf(page), [...page.slice(0, 12), alone])(alone)).toBe(false);
    expect(ghostCards(photoOf(page), [page[13], ghost])(ghost)).toBe(false);
  });
});

describe("exploreGrid", () => {
  it("retrouve tout le classeur, reliure comprise, depuis trois cartes de la dernière rangée", () => {
    expectSame(exploreGrid(bottomRow.slice(0, 3), photoOf(page)), page.filter((quad) => !bottomRow.slice(0, 3).includes(quad)));
  });

  it("retrouve aussi des cartes plus sombres que la table", () => {
    expectSame(exploreGrid(bottomRow, photoOf(page, { background: 0.95 })), page.slice(0, 12));
  });

  it("laisse les pochettes vides, mais avance au-delà", () => {
    const empty = page.slice(6, 12);
    const top = page.slice(0, 6);
    expectSame(exploreGrid(bottomRow, photoOf([...top, ...bottomRow], { empty })), top);
  });

  it("ne voit rien autour des cartes quand il n'y a que la table", () => {
    expect(exploreGrid(bottomRow, photoOf(bottomRow))).toEqual([]);
    expect(exploreGrid(bottomRow.slice(0, 2), photoOf(page))).toEqual([]);
  });
});
