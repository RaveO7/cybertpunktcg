import { describe, expect, it } from "vitest";
import { tiltRatio } from "@/lib/client/use-card-tilt";

describe("tiltRatio", () => {
  it("ramène la position du pointeur entre -1 et 1", () => {
    expect(tiltRatio(100, 100, 200)).toBe(-1);
    expect(tiltRatio(200, 100, 200)).toBe(0);
    expect(tiltRatio(300, 100, 200)).toBe(1);
    expect(tiltRatio(150, 100, 200)).toBe(-0.5);
  });

  it("borne un pointeur sorti de la carte", () => {
    expect(tiltRatio(50, 100, 200)).toBe(-1);
    expect(tiltRatio(400, 100, 200)).toBe(1);
  });
});
