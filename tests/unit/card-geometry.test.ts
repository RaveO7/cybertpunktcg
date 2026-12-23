import { describe, expect, it } from "vitest";
import { type Quad, quadAround, quartersToUpright } from "@/lib/card-recognition/geometry";

describe("quartersToUpright", () => {
  const [topLeft, topRight, bottomRight, bottomLeft] = quadAround({ x: 0, y: 0 }, 100);

  it.each<[string, Quad, number]>([
    ["droite", [topLeft, topRight, bottomRight, bottomLeft], 0],
    ["haut à droite de la photo", [topRight, bottomRight, bottomLeft, topLeft], 3],
    ["à l'envers", [bottomRight, bottomLeft, topLeft, topRight], 2],
    ["haut à gauche de la photo", [bottomLeft, topLeft, topRight, bottomRight], 1],
  ])("carte %s", (_, quad, quarters) => {
    expect(quartersToUpright(quad)).toBe(quarters);
  });
});
