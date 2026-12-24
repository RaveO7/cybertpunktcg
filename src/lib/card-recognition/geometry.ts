// Géométrie d'une carte posée à plat et photographiée de biais : homographies et quadrilatères.

export type Point = { x: number; y: number };
/** Coins dans l'ordre haut-gauche, haut-droit, bas-droit, bas-gauche de la carte. */
export type Quad = [Point, Point, Point, Point];
/** Matrice 3 × 3 en ligne, dernier terme à 1. */
export type Homography = number[];
export type PointPair = { from: Point; to: Point };

/** Résout un système linéaire par élimination de Gauss ; null s'il est dégénéré. */
function solve(matrix: number[][], values: number[]): number[] | null {
  const size = values.length;
  const rows = matrix.map((row, i) => [...row, values[i]]);
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let r = column + 1; r < size; r++) if (Math.abs(rows[r][column]) > Math.abs(rows[pivot][column])) pivot = r;
    if (Math.abs(rows[pivot][column]) < 1e-9) return null;
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    for (let r = 0; r < size; r++) {
      if (r === column) continue;
      const factor = rows[r][column] / rows[column][column];
      for (let c = column; c <= size; c++) rows[r][c] -= factor * rows[column][c];
    }
  }
  return rows.map((row, i) => row[size] / row[i]);
}

/** Moindres carrés : `equations` contient [coefficients, valeur]. */
function leastSquares(equations: [number[], number][], size: number): number[] | null {
  const matrix = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const values = new Array<number>(size).fill(0);
  for (const [row, value] of equations) {
    for (let i = 0; i < size; i++) {
      values[i] += row[i] * value;
      for (let j = 0; j < size; j++) matrix[i][j] += row[i] * row[j];
    }
  }
  return solve(matrix, values);
}

export function fitAffine(pairs: PointPair[]): Homography | null {
  const fitted = leastSquares(
    pairs.flatMap(({ from, to }): [number[], number][] => [
      [[from.x, from.y, 1, 0, 0, 0], to.x],
      [[0, 0, 0, from.x, from.y, 1], to.y],
    ]),
    6,
  );
  return fitted && [...fitted, 0, 0, 1];
}

export function fitHomography(pairs: PointPair[]): Homography | null {
  // Photo ramenée autour de 0 et à l'échelle 1 : sans cela, le système est mal conditionné.
  const cx = pairs.reduce((sum, { to }) => sum + to.x, 0) / pairs.length;
  const cy = pairs.reduce((sum, { to }) => sum + to.y, 0) / pairs.length;
  const unit = Math.max(1e-6, ...pairs.map(({ to }) => Math.hypot(to.x - cx, to.y - cy)));
  const fitted = leastSquares(
    pairs.flatMap(({ from, to }): [number[], number][] => {
      const u = (to.x - cx) / unit;
      const v = (to.y - cy) / unit;
      return [
        [[from.x, from.y, 1, 0, 0, 0, -u * from.x, -u * from.y], u],
        [[0, 0, 0, from.x, from.y, 1, -v * from.x, -v * from.y], v],
      ];
    }),
    8,
  );
  if (!fitted) return null;
  const [a, b, c, d, e, f, g, h] = fitted;
  return [a * unit + cx * g, b * unit + cx * h, c * unit + cx, d * unit + cy * g, e * unit + cy * h, f * unit + cy, g, h, 1];
}

export function project(h: Homography, x: number, y: number): Point {
  const w = h[6] * x + h[7] * y + h[8];
  return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w };
}

/** Coins d'une carte de largeur 1 et de hauteur `aspect`, une fois projetée. */
export function projectCard(h: Homography, aspect: number): Quad {
  return [project(h, 0, 0), project(h, 1, 0), project(h, 1, aspect), project(h, 0, aspect)];
}

export function quadCenter(quad: Quad): Point {
  return { x: quad.reduce((sum, p) => sum + p.x, 0) / 4, y: quad.reduce((sum, p) => sum + p.y, 0) / 4 };
}

/** Quarts de tour, de 0 à 3, qui remettent droite une carte photographiée couchée ou à l'envers. */
export function quartersToUpright([topLeft, topRight]: Quad): number {
  const quarters = Math.round(Math.atan2(topRight.y - topLeft.y, topRight.x - topLeft.x) / (Math.PI / 2));
  return (4 - quarters) % 4;
}

/** Hauteur d'une carte pour une largeur de 1. */
export const CARD_HEIGHT = 1.4;

/** Carte droite de largeur donnée autour d'un point : cadre d'une carte montrée à la main. */
export function quadAround({ x, y }: Point, width: number): Quad {
  const left = x - width / 2;
  const right = x + width / 2;
  const top = y - (width * CARD_HEIGHT) / 2;
  const bottom = y + (width * CARD_HEIGHT) / 2;
  return [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
}

/** Rectangle droit qui contient le quadrilatère. */
export function quadBounds(quad: Quad) {
  const xs = quad.map(({ x }) => x);
  const ys = quad.map(({ y }) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

const side = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

/** Vrai pour un quadrilatère convexe aux proportions d'une carte vue sous un angle raisonnable. */
export function isPlausibleCard(quad: Quad, aspect: number): boolean {
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [quad[i], quad[(i + 1) % 4], quad[(i + 2) % 4]];
    // Coins toujours dans le sens horaire : une carte vue en miroir est un faux positif.
    if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 0) return false;
  }
  const [top, right, bottom, left] = quad.map((point, i) => side(point, quad[(i + 1) % 4]));
  const similar = (a: number, b: number) => Math.max(a, b) < 1.8 * Math.min(a, b);
  const ratio = (left + right) / (top + bottom) / aspect;
  return similar(top, bottom) && similar(left, right) && ratio > 0.5 && ratio < 1.8;
}

export function insideQuad(quad: Quad, point: Point): boolean {
  return quad.every((a, i) => {
    const b = quad[(i + 1) % 4];
    return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x) > 0;
  });
}

/** Au-delà de ce recouvrement, une place est celle d'une carte déjà connue, ou mord sur elle. */
export const MAX_OVERLAP = 0.25;
const SPREAD = [0.1, 0.3, 0.5, 0.7, 0.9];

/** Part de `quad` recouverte par une autre place, mesurée en quelques points. */
export function overlap(quad: Quad, other: Quad): number {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  let covered = 0;
  for (const v of SPREAD) {
    for (const u of SPREAD) {
      const top = { x: topLeft.x + (topRight.x - topLeft.x) * u, y: topLeft.y + (topRight.y - topLeft.y) * u };
      const bottom = { x: bottomLeft.x + (bottomRight.x - bottomLeft.x) * u, y: bottomLeft.y + (bottomRight.y - bottomLeft.y) * u };
      if (insideQuad(other, { x: top.x + (bottom.x - top.x) * v, y: top.y + (bottom.y - top.y) * v })) covered++;
    }
  }
  return covered / SPREAD.length ** 2;
}

function area(polygon: Point[]): number {
  return Math.abs(polygon.reduce((sum, a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    return sum + a.x * b.y - b.x * a.y;
  }, 0)) / 2;
}

/** Part d'une carte (0 à 1) qui est dans le cadre de la photo ; le reste dépasse du bord. */
export function visibleShare(quad: Quad, frame: { left: number; top: number; width: number; height: number }): number {
  const { left, top } = frame;
  const right = left + frame.width;
  const bottom = top + frame.height;
  // Distance signée à chaque bord, positive à l'intérieur : le quadrilatère est rogné un bord après l'autre.
  const borders: ((point: Point) => number)[] = [({ x }) => x - left, ({ x }) => right - x, ({ y }) => y - top, ({ y }) => bottom - y];
  const visible = borders.reduce<Point[]>(
    (polygon, distance) =>
      polygon.flatMap((a, i) => {
        const b = polygon[(i + 1) % polygon.length];
        const [from, to] = [distance(a), distance(b)];
        const crossing = from / (from - to);
        const cut = from >= 0 !== to >= 0 ? [{ x: a.x + crossing * (b.x - a.x), y: a.y + crossing * (b.y - a.y) }] : [];
        return from >= 0 ? [a, ...cut] : cut;
      }),
    quad,
  );
  return area(visible) / area(quad);
}
