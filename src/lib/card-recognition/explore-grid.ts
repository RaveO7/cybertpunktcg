// Cartes voisines de celles déjà trouvées : classeur, étalage… Une carte y est
// signalée même si rien n'y est reconnu.
import { snapToEdges, usualEdges } from "./card-edges";
import { CARD_HEIGHT, isPlausibleCard, MAX_OVERLAP, overlap, type Point, type Quad } from "./geometry";
import { emptyPlaces } from "./missed-cards";
import type { GrayImage } from "./sift";

/** Écart d'une carte à sa voisine, en côtés de carte : pochettes serrées ou larges, puis de part et d'autre de la reliure. */
const STEPS_ASIDE = [1.07, 1.2, 1.4];
const STEPS_BELOW = [1, 1.1, 1.2];
/** Part de la netteté habituelle : le décor et les pochettes n'en ont pas la moitié. */
const MIN_STRENGTH = 0.4;
/** Netteté d'une fausse carte ; la plus faible des vraies en a le double. */
const GHOST_STRENGTH = 0.2;
/** En dessous, trop peu de cartes pour dire ce qui est habituel sur la photo. */
const MIN_FOR_USUAL = 4;
/** Avec une ou deux cartes, le bord habituel n'est pas fiable : du texte ou un cadre passerait pour une carte. */
const MIN_TO_EXPLORE = 3;

const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Places voisines d'une carte, dans son propre sens : la perspective est celle de la carte elle-même. */
function neighboursOf(quad: Quad): Quad[] {
  const [topLeft, topRight, bottomRight, bottomLeft] = quad;
  const [left, right] = [middle(topLeft, bottomLeft), middle(topRight, bottomRight)];
  const [top, bottom] = [middle(topLeft, topRight), middle(bottomLeft, bottomRight)];
  const across = { x: right.x - left.x, y: right.y - left.y };
  const down = { x: bottom.x - top.x, y: bottom.y - top.y };
  const moves = [...STEPS_ASIDE.map((step) => ({ side: across, step })), ...STEPS_BELOW.map((step) => ({ side: down, step }))];
  return moves.flatMap(({ side, step }) =>
    [1, -1].map((way) => quad.map(({ x, y }) => ({ x: x + way * step * side.x, y: y + way * step * side.y })) as Quad),
  );
}

/** Reconnaît une fausse carte, née de détails pris à plusieurs vraies : en travers d'une autre et sans aucun bord. */
export function ghostCards(image: GrayImage, found: Quad[]): (quad: Quad) => boolean {
  if (found.length < MIN_FOR_USUAL) return () => false;
  const usual = usualEdges(image, found);
  return (quad) => {
    if (!found.some((other) => other !== quad && overlap(quad, other) > MAX_OVERLAP)) return false;
    const snapped = snapToEdges(image, quad, usual);
    return !snapped || snapped.strength < GHOST_STRENGTH * usual.strength;
  };
}

/** `empty` : pochette vide, à ne pas montrer, mais d'où l'on continue à avancer ; `strength` : netteté de ses bords. */
type Place = { quad: Quad; empty: boolean; strength: number };

/** Cartes vues en avançant de voisine en voisine à partir des cartes trouvées, dans tous les sens. */
export function exploreGrid(found: Quad[], image: GrayImage): Quad[] {
  if (found.length < MIN_TO_EXPLORE) return [];
  const usual = usualEdges(image, found);
  const isEmpty = emptyPlaces(image, found);
  const look = (expected: Quad): Place[] => {
    const snapped = snapToEdges(image, expected, usual);
    if (!snapped || snapped.strength < MIN_STRENGTH * usual.strength || !isPlausibleCard(snapped.quad, CARD_HEIGHT)) return [];
    return [{ ...snapped, empty: isEmpty(snapped.quad) }];
  };
  const known = [...found];
  const free = (quad: Quad) => known.every((other) => overlap(quad, other) <= MAX_OVERLAP);
  const placesAround = (quad: Quad) => neighboursOf(quad).filter(free).flatMap(look);
  const seen: Quad[] = [];
  let places = found.flatMap(placesAround);
  // La place aux bords les plus nets d'abord : une place mal visée, à cheval sur deux cartes, en a de moins nets.
  while ((places = places.filter(({ quad }) => free(quad))).length > 0) {
    const best = places.reduce((a, b) => (b.strength > a.strength ? b : a));
    known.push(best.quad);
    if (!best.empty) seen.push(best.quad);
    places.push(...placesAround(best.quad));
  }
  return seen;
}
