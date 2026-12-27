import { describe, expect, it } from "vitest";
import { type PicturedCopy, repeatedCopies } from "@/components/evaluation/same-copies";

type Spot = [card: string, column: number, row: number, printing?: string, lookalikes?: string[]];
const WIDTH = 100;

/** Photo de cartes rangées en grille ; `zoom` et `shift` : la même table vue de plus près, décalée. */
function photo(id: string, spots: Spot[], { source = "annonce", zoom = 1, shift = 0 } = {}): PicturedCopy[] {
  return spots.map(([cardId, column, row, printing = cardId, lookalikes = []], i) => {
    const left = (column * 120 - shift) * zoom + 20;
    const top = row * 160 * zoom + 20;
    const [w, h] = [WIDTH * zoom, 140 * zoom];
    return {
      id: `${id}${i}`,
      photoId: id,
      source,
      printing: { id: printing, cardId },
      lookalikes: new Set(lookalikes),
      quad: [{ x: left, y: top }, { x: left + w, y: top }, { x: left + w, y: top + h }, { x: left, y: top + h }],
    };
  });
}

function repeats(photos: PicturedCopy[][], everywhere = false) {
  const frame = { left: 0, top: 0, width: 640, height: 480 };
  return Object.fromEntries(repeatedCopies(photos.flat(), new Map(photos.map(([{ photoId }]) => [photoId, frame])), everywhere));
}

const ROW: Spot[] = [["a", 0, 0], ["b", 1, 0], ["c", 2, 0], ["d", 3, 0]];

describe("repeatedCopies", () => {
  it("lot entier puis gros plan : la photo la plus proche compte", () => {
    expect(repeats([photo("A", ROW), photo("B", [["b", 0, 0]], { zoom: 2 })])).toEqual({ A1: "B0" });
  });

  it("deux photos d'une même rangée, décalées : une voisine à la même place suffit", () => {
    const next: Spot[] = [["c", 2, 0], ["d", 3, 0], ["e", 4, 0], ["f", 5, 0], ["g", 6, 0], ["h", 7, 0]];
    expect(repeats([photo("A", ROW), photo("B", next, { shift: 240 })])).toEqual({ B0: "A2", B1: "A3" });
  });

  it("même carte au milieu d'autres cartes, disposées autrement : deuxième exemplaire", () => {
    expect(repeats([photo("A", ROW), photo("B", [["x", 0, 0], ["b", 1, 0], ["y", 2, 0], ["z", 3, 0]])])).toEqual({});
  });

  it("même lot étalé autrement : compté une fois", () => {
    const shuffled: Spot[] = [["d", 0, 0], ["b", 1, 1], ["a", 2, 0], ["c", 0, 1]];
    expect(Object.keys(repeats([photo("A", ROW), photo("B", shuffled)]))).toHaveLength(4);
  });

  describe("photo dont toutes les cartes sont réparties sur plusieurs autres, disposées autrement", () => {
    // Chaque photo de détail partage une seule carte avec la première : insuffisant pour les rapprocher deux à deux.
    const details = (options: { source?: string }) =>
      ["a", "b", "c", "d"].map((card, i) => photo(`D${i}`, [[`x${i}`, 0, 0], [card, 1, 0], [`y${i}`, 2, 0], [`z${i}`, 3, 0]], options));

    it("annonce : c'est le lot entier, chaque carte est comptée une fois", () => {
      expect(Object.keys(repeats([photo("A", ROW), ...details({})]))).toHaveLength(4);
    });

    it("photos choisies à la main : ce sont peut-être des doubles, tous comptés", () => {
      const own = { source: "" };
      expect(repeats([photo("A", ROW, own), ...details(own)])).toEqual({});
    });
  });

  it("deux exemplaires côte à côte restent deux, revus ou non de près", () => {
    const pair: Spot[] = [["a", 0, 0], ["a", 1, 0], ["b", 2, 0]];
    expect(repeats([photo("A", pair), photo("B", [["a", 0, 0]], { zoom: 2 })])).toEqual({ B0: "A0" });
  });

  it("version lue autrement sur la photo d'ensemble : même carte, version de la photo proche ; vraies versions différentes : deux", () => {
    const overview = photo("A", [["a", 0, 0], ["b", 1, 0, "b-promo", ["b-promo", "b-main"]]]);
    expect(repeats([overview, photo("B", [["b", 0, 0, "b-main"]], { zoom: 2 })])).toEqual({ A1: "B0" });
    expect(repeats([overview, photo("B", [["b", 0, 0, "b-other"]], { zoom: 2 })])).toEqual({});
  });

  it("deux annonces ne se mélangent pas", () => {
    expect(repeats([photo("A", ROW), photo("B", ROW, { source: "autre" })])).toEqual({});
  });

  it("photos choisies à la main : lot entier puis gros plans, chaque carte comptée une fois", () => {
    const own = { source: "" };
    const closeUps = [photo("B", [["b", 0, 0]], { ...own, zoom: 2 }), photo("C", [["d", 0, 0]], { ...own, zoom: 2 })];
    expect(repeats([photo("A", ROW, own), ...closeUps])).toEqual({ A1: "B0", A3: "C0" });
    // Gros plans choisis avant la photo du lot : même résultat.
    expect(repeats([...closeUps, photo("A", ROW, own)])).toEqual({ A1: "B0", A3: "C0" });
    expect(Object.keys(repeats([photo("A", ROW, own), photo("B", ROW, { ...own, zoom: 1.2 })]))).toHaveLength(4);
  });

  it("photos choisies à la main, une carte par photo : chaque photo est un exemplaire", () => {
    const own = { source: "" };
    const singles = [photo("A", [["b", 0, 0]], own), photo("B", [["b", 0, 0]], own)];
    expect(repeats(singles)).toEqual({});
    expect(Object.keys(repeats(singles, true))).toHaveLength(1);
  });
});
