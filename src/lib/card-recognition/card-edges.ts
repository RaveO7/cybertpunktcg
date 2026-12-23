// Bords d'une carte à une place attendue : quatre lignes où la lumière change d'un seul coup, d'un bout à l'autre.
import { type Point, type Quad, quadCenter } from "./geometry";
import type { GrayImage } from "./sift";

/** Distance cherchée de part et d'autre du bord attendu, et pas, en largeurs de carte. */
const REACH = 0.21;
const PACE = 0.03;
/** Demi-épaisseur comparée de chaque côté d'un bord, en largeurs de carte. */
const BAND = 0.025;
const SAMPLES = 24;
/** Juste à côté d'une carte, en distances du centre au bord. */
const OUTSIDE = 1.06;
/** Écart entre les deux bouts d'un bord, en pas : au-delà, il ne serait plus celui d'une carte posée comme sa voisine. */
const MAX_TILT = 5;
/** À force égale : la taille attendue d'abord, puis la place attendue. */
const SIZE_COST = 1;
const DISTANCE_COST = 0.3;

/** Le côté extérieur d'un vrai bord a la lumière du fond : sinon, c'est une ligne imprimée sur la carte. */
const BACKGROUND_COST = 0.5;
const OFFSETS = Array.from({ length: Math.round((2 * REACH) / PACE) + 1 }, (_, i) => -REACH + i * PACE);

function lightAt({ width, height, data }: GrayImage, x: number, y: number): number {
  const column = Math.min(width - 1, Math.max(0, Math.round(x)));
  const row = Math.min(height - 1, Math.max(0, Math.round(y)));
  return data[row * width + column];
}

/** 1 : cartes plus claires que ce qui les entoure (classeur noir) ; -1 : plus sombres (table claire). */
type Contour = 1 | -1;
/** `background` : lumière autour des cartes ; `strength` : netteté de leurs bords. */
export type UsualEdges = { contour: Contour; background: number; strength: number };
type EdgeKind = Pick<UsualEdges, "contour" | "background">;

const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];

/** `shift` : distance au bord attendu, vers l'intérieur de la carte, en largeurs de carte. */
type Edge = { from: Point; to: Point; strength: number; shift: number };

/** Bords possibles près du segment `a`-`b`, le plus marqué pour chaque distance : la carte peut être un peu tournée. */
function findEdges(image: GrayImage, a: Point, b: Point, size: number, { contour, background }: EdgeKind): Edge[] {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  // Saut de lumière en chaque point du segment, pour chaque décalage.
  const jumps = OFFSETS.map((offset) =>
    Array.from({ length: SAMPLES }, (_, i) => {
      const along = 0.08 + (0.84 * i) / (SAMPLES - 1);
      const x = a.x + (b.x - a.x) * along + normal.x * offset * size;
      const y = a.y + (b.y - a.y) * along + normal.y * offset * size;
      const [dx, dy] = [normal.x * BAND * size, normal.y * BAND * size];
      const outside = lightAt(image, x - dx, y - dy);
      return contour * (lightAt(image, x + dx, y + dy) - outside) - BACKGROUND_COST * Math.abs(outside - background);
    }),
  );
  const moved = (point: Point, offset: number) => ({ x: point.x + normal.x * offset * size, y: point.y + normal.y * offset * size });
  const edges: Edge[] = [];
  for (let first = 0; first < OFFSETS.length; first++) {
    for (let last = Math.max(0, first - MAX_TILT); last <= Math.min(OFFSETS.length - 1, first + MAX_TILT); last++) {
      let sum = 0;
      for (let i = 0; i < SAMPLES; i++) sum += jumps[Math.round(first + ((last - first) * i) / (SAMPLES - 1))][i];
      const strength = sum / SAMPLES;
      if (strength <= (edges[first + last]?.strength ?? 0)) continue;
      edges[first + last] = { from: moved(a, OFFSETS[first]), to: moved(b, OFFSETS[last]), strength, shift: (OFFSETS[first] + OFFSETS[last]) / 2 };
    }
  }
  return edges.filter((edge) => edge);
}

/** Deux bords opposés, choisis ensemble : une carte a la taille de sa voisine, ce que n'a pas un bord de pochette. */
function pairEdges(some: Edge[], others: Edge[]): [Edge, Edge] | null {
  let best: [Edge, Edge] | null = null;
  let highest = 0;
  for (const a of some) {
    for (const b of others) {
      const value = (a.strength + b.strength) * (1 - SIZE_COST * Math.abs(a.shift + b.shift) - DISTANCE_COST * Math.abs(a.shift - b.shift));
      if (value > highest) [highest, best] = [value, [a, b]];
    }
  }
  return best;
}

/** Point où se croisent deux bords. */
function crossing(p: Edge, q: Edge): Point {
  const [px, py, qx, qy] = [p.to.x - p.from.x, p.to.y - p.from.y, q.to.x - q.from.x, q.to.y - q.from.y];
  const along = ((q.from.x - p.from.x) * qy - (q.from.y - p.from.y) * qx) / (px * qy - py * qx);
  return { x: p.from.x + along * px, y: p.from.y + along * py };
}

/** Cadre collé aux bords trouvés près de `expected`, et leur force ; null s'il n'y en a aucun. */
export function snapToEdges(image: GrayImage, expected: Quad, kind: EdgeKind): { quad: Quad; strength: number } | null {
  const size = Math.hypot(expected[1].x - expected[0].x, expected[1].y - expected[0].y);
  const [top, right, bottom, left] = expected.map((corner, i) => findEdges(image, corner, expected[(i + 1) % 4], size, kind));
  const rows = pairEdges(top, bottom);
  const columns = pairEdges(left, right);
  if (!rows || !columns) return null;
  const quad: Quad = [crossing(columns[0], rows[0]), crossing(rows[0], columns[1]), crossing(columns[1], rows[1]), crossing(rows[1], columns[0])];
  // Un bord peut se perdre dans une pochette sombre : le plus faible des quatre ne compte pas.
  const [, second] = [...rows, ...columns].map(({ strength }) => strength).sort((a, b) => a - b);
  return { quad, strength: second };
}

function lightAround(image: GrayImage, quads: Quad[]): number {
  return median(
    quads.flatMap((quad) => {
      const center = quadCenter(quad);
      return quad.map((corner, i) => {
        const next = quad[(i + 1) % 4];
        const side = { x: (corner.x + next.x) / 2, y: (corner.y + next.y) / 2 };
        return lightAt(image, center.x + (side.x - center.x) * OUTSIDE, center.y + (side.y - center.y) * OUTSIDE);
      });
    }),
  );
}

/** Ce à quoi ressemble le bord d'une carte sur cette photo, d'après celles déjà trouvées. */
export function usualEdges(image: GrayImage, cards: Quad[]): UsualEdges {
  const background = lightAround(image, cards);
  const strengthOf = (contour: Contour) =>
    median(cards.map((quad) => snapToEdges(image, quad, { contour, background })?.strength ?? 0));
  const [brighter, darker] = [strengthOf(1), strengthOf(-1)];
  return brighter >= darker ? { contour: 1, background, strength: brighter } : { contour: -1, background, strength: darker };
}
