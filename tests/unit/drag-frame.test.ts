import { describe, expect, it } from "vitest";
import { dragFrame } from "@/components/evaluation/drag-frame";
import { type Quad, quadBounds } from "@/lib/card-recognition/geometry";

const photo = { left: 0, top: 100, width: 1000, height: 800 };
const frame: Quad = [{ x: 200, y: 300 }, { x: 400, y: 300 }, { x: 400, y: 580 }, { x: 200, y: 580 }];
const drag = (quad: Quad, grip: Parameters<typeof dragFrame>[1], x: number, y: number) => quadBounds(dragFrame(quad, grip, { x, y }, photo, 20));

describe("dragFrame", () => {
  it("resserre le cadre sur la bande visible d'une carte cachée, le coin opposé ne bouge pas", () => {
    expect(drag(frame, 2, -150, 0)).toEqual({ left: 200, top: 300, width: 50, height: 280 });
    expect(drag(frame, 0, 150, 10)).toEqual({ left: 350, top: 310, width: 50, height: 270 });
    expect(drag(frame, 1, 30, -40)).toEqual({ left: 200, top: 260, width: 230, height: 320 });
    expect(drag(frame, 3, -30, 40)).toEqual({ left: 170, top: 300, width: 230, height: 320 });
  });

  it("garde une taille minimale : un coin ne passe pas de l'autre côté", () => {
    expect(drag(frame, 2, -900, -900)).toEqual({ left: 200, top: 300, width: 20, height: 20 });
    expect(drag(frame, 0, 900, 900)).toEqual({ left: 380, top: 560, width: 20, height: 20 });
  });

  it("reste dans la photo", () => {
    expect(drag(frame, "move", -900, -900)).toEqual({ left: 0, top: 100, width: 200, height: 280 });
    expect(drag(frame, 2, 5000, 5000)).toEqual({ left: 200, top: 300, width: 800, height: 600 });
  });

  it("déplace un cadre penché sans le redresser, même s'il dépasse déjà de la photo", () => {
    const tilted: Quad = [{ x: -20, y: 310 }, { x: 180, y: 300 }, { x: 190, y: 580 }, { x: -10, y: 590 }];
    expect(dragFrame(tilted, "move", { x: 5, y: 0 }, photo, 20)).toEqual(tilted.map(({ x, y }) => ({ x: x + 5, y })));
    expect(dragFrame(tilted, "move", { x: -50, y: 0 }, photo, 20)).toEqual(tilted);
  });
});
