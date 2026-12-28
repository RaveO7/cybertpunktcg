// Compare des images du catalogue à une carte de la photo dont la place est connue : quels détails y retrouve-t-on ?
import { COMPACT_SIZE, type FingerprintIndex } from "./fingerprints";
import { fitAffine, type Homography, type PointPair, project, type Quad } from "./geometry";
import type { Features } from "./sift";

/** Écart toléré à la position attendue, en largeur de carte. */
export const TOLERANCE = 0.035;
/** Même écart quand le cadre vient d'une autre image, puis est recalé : il est moins juste. */
const SHARED_TOLERANCE = 0.05;
/** Recalages d'un cadre sur les détails retrouvés, et détails qu'il y faut. */
const REFITS = 2;
const MIN_TO_REFIT = 8;
/** Détails assez ressemblants pour recaler un cadre. */
const MIN_REFIT_VALUE = 0.15;
/** Deux détails de la photo à moins de tant de pixels sont le même. */
const SAME_DETAIL = 6;

export type PlacedImage = { image: number; homography: Homography; quad: Quad };
/** Détails de la photo expliqués par une image : valeur (1 : identique) et détail du catalogue correspondant. */
type Found = Map<number, { value: number; reference: number }>;

/** Carré de la distance entre deux empreintes ; `limit` dès qu'elle est atteinte (les premières composantes pèsent le plus). */
export function descriptorDistance(a: Int8Array, i: number, b: Int8Array, j: number, limit: number): number {
  const startA = i * COMPACT_SIZE;
  const startB = j * COMPACT_SIZE;
  let distance = 0;
  for (let block = 0; block < COMPACT_SIZE; block += 4) {
    const d0 = a[startA + block] - b[startB + block];
    const d1 = a[startA + block + 1] - b[startB + block + 1];
    const d2 = a[startA + block + 2] - b[startB + block + 2];
    const d3 = a[startA + block + 3] - b[startB + block + 3];
    distance += d0 * d0 + d1 * d1 + d2 * d2 + d3 * d3;
    if (distance >= limit) return limit;
  }
  return distance;
}

/** Points de la photo rangés par carreau, pour ne comparer que ceux proches d'une position attendue. */
function photoGrid(photo: Features, cell: number) {
  const tiles = new Map<string, number[]>();
  for (let p = 0; p < photo.count; p++) {
    const key = `${Math.floor(photo.x[p] / cell)}:${Math.floor(photo.y[p] / cell)}`;
    const tile = tiles.get(key);
    if (tile) tile.push(p);
    else tiles.set(key, [p]);
  }
  return (x: number, y: number, reach: number) => {
    const found: number[] = [];
    for (let j = Math.floor((y - reach) / cell); j <= Math.floor((y + reach) / cell); j++) {
      for (let i = Math.floor((x - reach) / cell); i <= Math.floor((x + reach) / cell); i++) found.push(...(tiles.get(`${i}:${j}`) ?? []));
    }
    return found.filter((p) => Math.hypot(photo.x[p] - x, photo.y[p] - y) < reach);
  };
}

const widthOf = (quad: Quad) => Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y);
const sum = (values: Iterable<number>) => [...values].reduce((total, value) => total + value, 0);

export function photoComparer(photo: Features, descriptors: Int8Array, index: FingerprintIndex) {
  const near = photoGrid(photo, 16);

  /** Détail de la photo le plus proche de celui du catalogue, là où il devrait être. */
  function closestDetail(reference: number, homography: Homography, size: number, tolerance: number, maxDistance: number) {
    const at = project(homography, index.x[reference], index.y[reference]);
    let distance = maxDistance;
    let point = -1;
    for (const p of near(at.x, at.y, tolerance * size)) {
      const ratio = photo.scale[p] / (index.scale[reference] * size);
      if (ratio <= 0.6 || ratio >= 1.7) continue;
      const own = descriptorDistance(descriptors, p, index.descriptors, reference, distance);
      if (own < distance) [distance, point] = [own, p];
    }
    return { point, value: 1 - distance / maxDistance };
  }

  /**
   * Ressemblance d'une image avec la carte trouvée : chaque détail du catalogue est cherché là où il devrait être.
   * Plus fin que les votes pour départager les tirages, dont seuls le texte ou le numéro changent.
   */
  function resemblance({ image, homography, quad }: PlacedImage, maxDistance: number): number {
    const [start, end] = [index.offsets[image], index.offsets[image + 1]];
    let score = 0;
    for (let reference = start; reference < end; reference++) {
      score += closestDetail(reference, homography, widthOf(quad), TOLERANCE, maxDistance).value;
    }
    return score / (end - start);
  }

  function findDetails(image: number, homography: Homography, size: number, maxDistance: number): Found {
    const found: Found = new Map();
    for (let reference = index.offsets[image]; reference < index.offsets[image + 1]; reference++) {
      const { point, value } = closestDetail(reference, homography, size, SHARED_TOLERANCE, maxDistance);
      if (point >= 0 && value > (found.get(point)?.value ?? 0)) found.set(point, { value, reference });
    }
    return found;
  }

  /** Détails retrouvés dans ce cadre, recalé tant que l'image y gagne. */
  function fitDetails(image: number, homography: Homography, size: number, maxDistance: number): Found {
    let best = findDetails(image, homography, size, maxDistance);
    for (let pass = 0; pass < REFITS; pass++) {
      const pairs = [...best].flatMap(([point, { value, reference }]): PointPair[] =>
        value > MIN_REFIT_VALUE ? [{ from: { x: index.x[reference], y: index.y[reference] }, to: { x: photo.x[point], y: photo.y[point] } }] : [],
      );
      const refitted = pairs.length >= MIN_TO_REFIT ? fitAffine(pairs) : null;
      if (!refitted) break;
      const found = findDetails(image, refitted, size, maxDistance);
      const total = (details: Found) => sum([...details.values()].map(({ value }) => value));
      if (total(found) <= total(best)) break;
      best = found;
    }
    return best;
  }

  /**
   * Départage des dessins différents trouvés à la même place : tous sont essayés dans chacun de leurs cadres, et un
   * détail commun à plusieurs (texte de règle, gabarit) est partagé entre eux. Rend la note de chaque dessin.
   */
  function compareDesigns(designs: PlacedImage[], maxDistance: number): number[] {
    const best = designs.map(() => 0);
    for (const { homography, quad } of designs) {
      const found = designs.map(({ image }) => fitDetails(image, homography, widthOf(quad), maxDistance));
      const keyOf = (point: number) => `${Math.round(photo.x[point] / SAME_DETAIL)}:${Math.round(photo.y[point] / SAME_DETAIL)}`;
      const claims = new Map<string, number>();
      for (const details of found) {
        const own = new Map<string, number>();
        for (const [point, { value }] of details) own.set(keyOf(point), Math.max(own.get(keyOf(point)) ?? 0, value));
        for (const [key, value] of own) claims.set(key, (claims.get(key) ?? 0) + value);
      }
      found.forEach((details, i) => {
        const score = sum([...details].map(([point, { value }]) => value ** 2 / (claims.get(keyOf(point)) ?? value)));
        best[i] = Math.max(best[i], score);
      });
    }
    return best;
  }

  return { near, resemblance, compareDesigns };
}
