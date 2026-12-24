import { describe, expect, it } from "vitest";
import { dropCutRepeats } from "@/components/evaluation/cut-repeats";
import { type Quad, visibleShare } from "@/lib/card-recognition/geometry";

const rectangle = (left: number, top: number, width: number, height: number): Quad => [
  { x: left, y: top },
  { x: left + width, y: top },
  { x: left + width, y: top + height },
  { x: left, y: top + height },
];

describe("visibleShare", () => {
  const frame = { left: 0, top: 100, width: 1000, height: 800 };

  it("carte entière, coupée par un bord ou par un coin, ou hors de la photo", () => {
    expect(visibleShare(rectangle(10, 110, 100, 140), frame)).toBeCloseTo(1);
    expect(visibleShare(rectangle(10, -5, 100, 140), frame)).toBeCloseTo(0.25);
    expect(visibleShare(rectangle(950, 830, 100, 140), frame)).toBeCloseTo(0.25);
    expect(visibleShare(rectangle(1100, 200, 100, 140), frame)).toBe(0);
  });

  it("carte tournée : la surface réelle compte, pas le rectangle qui l'entoure", () => {
    const diamond: Quad = [{ x: 0, y: 400 }, { x: 100, y: 500 }, { x: 0, y: 600 }, { x: -100, y: 500 }];
    expect(visibleShare(diamond, frame)).toBeCloseTo(0.5);
  });
});

describe("dropCutRepeats", () => {
  const card = (id: number, photoId: string, cardId: string, visible: number, source = "") => ({ id, photoId, source, printing: { cardId }, visible });
  const kept = (cards: ReturnType<typeof card>[]) => dropCutRepeats(cards).map(({ id }) => id);

  it("retire le morceau d'une carte mieux vue sur une autre photo", () => {
    expect(kept([card(1, "a", "souvenirs", 1), card(2, "b", "souvenirs", 0.25), card(3, "b", "placide", 1)])).toEqual([1, 3]);
  });

  it("garde une carte coupée vue nulle part ailleurs, ou à côté de son double sur la même photo", () => {
    expect(kept([card(1, "a", "souvenirs", 0.25), card(2, "b", "placide", 1)])).toEqual([1, 2]);
    expect(kept([card(1, "a", "souvenirs", 1), card(2, "a", "souvenirs", 0.25)])).toEqual([1, 2]);
  });

  it("ne compare pas deux annonces entre elles", () => {
    expect(kept([card(1, "a", "souvenirs", 1, "annonce 1"), card(2, "b", "souvenirs", 0.25, "annonce 2")])).toEqual([1, 2]);
  });

  it("deux morceaux d'une même carte : le plus grand reste", () => {
    expect(kept([card(1, "a", "souvenirs", 0.3), card(2, "b", "souvenirs", 0.4)])).toEqual([2]);
  });

  it("garde une carte presque entière : ce peut être un vrai double", () => {
    expect(kept([card(1, "a", "souvenirs", 1), card(2, "b", "souvenirs", 0.8)])).toEqual([1, 2]);
  });
});
