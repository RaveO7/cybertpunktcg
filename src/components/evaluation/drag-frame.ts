import { type Point, type Quad, quadBounds } from "@/lib/card-recognition/geometry";

/** Partie du cadre tirée : le cadre entier, ou un coin dans l'ordre des coins d'un `Quad`. */
export type FrameGrip = "move" | 0 | 1 | 2 | 3;
type Area = { left: number; top: number; width: number; height: number };

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/**
 * Cadre déplacé, ou redimensionné par un coin, sans sortir de la photo. Proportions libres : d'une carte cachée sous
 * une autre, on n'entoure que la bande visible.
 */
export function dragFrame(quad: Quad, grip: FrameGrip, { x, y }: Point, area: Area, minSide: number): Quad {
  const { left, top, width, height } = quadBounds(quad);
  const [right, bottom] = [left + width, top + height];
  const [areaRight, areaBottom] = [area.left + area.width, area.top + area.height];
  if (grip === "move") {
    // Un cadre proposé peut déjà dépasser de la photo : il n'est pas ramené d'un coup.
    const dx = clamp(x, Math.min(0, area.left - left), Math.max(0, areaRight - right));
    const dy = clamp(y, Math.min(0, area.top - top), Math.max(0, areaBottom - bottom));
    return quad.map((corner) => ({ x: corner.x + dx, y: corner.y + dy })) as Quad;
  }
  const onLeft = grip === 0 || grip === 3;
  const onTop = grip === 0 || grip === 1;
  const l = onLeft ? Math.min(Math.max(left + x, area.left), right - minSide) : left;
  const r = onLeft ? right : Math.max(Math.min(right + x, areaRight), left + minSide);
  const t = onTop ? Math.min(Math.max(top + y, area.top), bottom - minSide) : top;
  const b = onTop ? bottom : Math.max(Math.min(bottom + y, areaBottom), top + minSide);
  return [{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }];
}
