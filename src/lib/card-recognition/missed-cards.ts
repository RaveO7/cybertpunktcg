// Cartes ratées d'un classeur ou d'un étalage : les cartes trouvées dessinent une grille, dont une case contrastée
// mais sans carte reconnue est montrée à l'utilisateur.
import type { GrayImage } from "./sift";
import { insideQuad, MAX_OVERLAP, overlap, type Point, type Quad, quadBounds, quadCenter } from "./geometry";

type Placed = { quad: Quad; center: Point; width: number; height: number };

/** Contraste d'une case, comparé à celui des cartes trouvées : une pochette vide en a la moitié au plus, une carte floue presque autant. */
const MIN_CONTRAST = 0.65;
/** Écart mesuré tous les N pixels : bien assez pour un contraste. */
const CONTRAST_STEP = 6;
/** Partie centrale d'un cadre, en fraction de sa taille. */
const INNER = 0.85;
/** Débord permis hors des cartes trouvées, en fraction de carte. */
const OUTSIDE = 0.4;
/** Pas de la grille cherchés jusqu'à cette distance, en largeurs de carte : la perspective les change plus loin. */
const NEARBY = 3;

function place(quad: Quad): Placed {
  const { width, height } = quadBounds(quad);
  return { quad, center: quadCenter(quad), width, height };
}

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

const overlaps = (a: Placed, b: Placed) => gap(a.center, b.center) < 0.6 * a.width;

const average = (quads: Quad[]) =>
  quads[0].map((_, corner) => ({
    x: quads.reduce((sum, quad) => sum + quad[corner].x, 0) / quads.length,
    y: quads.reduce((sum, quad) => sum + quad[corner].y, 0) / quads.length,
  })) as Quad;

/** Pas de la grille d'une carte à sa voisine de droite ou du dessous. */
function gridSteps(cards: Placed[]): { from: Point; step: Point }[] {
  return cards.flatMap((a) =>
    cards.flatMap((b) => {
      const step = { x: b.center.x - a.center.x, y: b.center.y - a.center.y };
      const beside = Math.abs(step.y) < 0.4 * a.height && step.x > 0.8 * a.width && step.x < 1.5 * a.width;
      const below = Math.abs(step.x) < 0.6 * a.width && step.y > 0.8 * a.height && step.y < 1.4 * a.height;
      return beside || below ? [{ from: a.center, step }] : [];
    }),
  );
}

/** Écart type de la lumière dans un cadre, sans ses bords : un cadre un peu décalé mord sur la carte d'à côté. */
function contrast(image: GrayImage, whole: Quad): number {
  const center = quadCenter(whole);
  const quad = whole.map(({ x, y }) => ({ x: center.x + (x - center.x) * INNER, y: center.y + (y - center.y) * INNER })) as Quad;
  const { left, top, width, height } = quadBounds(quad);
  const lights: number[] = [];
  for (let y = Math.max(0, Math.floor(top)); y < Math.min(image.height, top + height); y += CONTRAST_STEP) {
    for (let x = Math.max(0, Math.floor(left)); x < Math.min(image.width, left + width); x += CONTRAST_STEP) {
      if (insideQuad(quad, { x, y })) lights.push(image.data[y * image.width + x]);
    }
  }
  if (lights.length === 0) return 0;
  const mean = lights.reduce((sum, light) => sum + light, 0) / lights.length;
  return Math.sqrt(lights.reduce((sum, light) => sum + (light - mean) ** 2, 0) / lights.length);
}

/** Entre les cartes des rangées et colonnes voisines, à une fraction de carte près : au-delà, c'est le décor autour du classeur. */
function insideGrid(cards: Placed[], { center: { x, y }, width, height }: Placed): boolean {
  const xs = cards.filter(({ center }) => Math.abs(center.y - y) < 1.3 * height).map(({ center }) => center.x);
  const ys = cards.filter(({ center }) => Math.abs(center.x - x) < 1.3 * width).map(({ center }) => center.y);
  return (
    x > Math.min(...xs) - OUTSIDE * width &&
    x < Math.max(...xs) + OUTSIDE * width &&
    y > Math.min(...ys) - OUTSIDE * height &&
    y < Math.max(...ys) + OUTSIDE * height
  );
}

/** Reconnaît une pochette vide, bien moins contrastée que les cartes trouvées sur la même photo. */
export function emptyPlaces(image: GrayImage, found: Quad[]): (quad: Quad) => boolean {
  const contrasts = found.map((quad) => contrast(image, quad)).sort((a, b) => a - b);
  const usual = contrasts[contrasts.length >> 1];
  return (quad) => contrast(image, quad) < MIN_CONTRAST * usual;
}

/** Cases de la grille où une carte semble présente. */
export function findMissedCards(found: Quad[], image: GrayImage): Quad[] {
  const cards = found.map(place);
  const steps = gridSteps(cards);
  // Chaque case vide est visée depuis plusieurs voisines : la moyenne corrige la perspective.
  const spots: Quad[][] = [];
  for (const card of cards) {
    for (const { from, step } of steps) {
      if (gap(from, card.center) > NEARBY * card.width) continue;
      for (const direction of [1, -1]) {
        const aim = place(card.quad.map(({ x, y }) => ({ x: x + direction * step.x, y: y + direction * step.y })) as Quad);
        if (cards.some((other) => overlaps(other, aim))) continue;
        const spot = spots.find(([first]) => overlaps(place(first), aim));
        if (spot) spot.push(aim.quad);
        else spots.push([aim.quad]);
      }
    }
  }
  const looksEmpty = emptyPlaces(image, found);
  return spots
    .map((aims) => place(average(aims)))
    .filter((spot) => insideGrid(cards, spot) && !cards.some((card) => overlap(spot.quad, card.quad) > MAX_OVERLAP))
    .map(({ quad }) => quad)
    .filter((quad) => !looksEmpty(quad));
}
