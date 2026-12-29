// Reconnaissance des cartes d'une photo : chaque point de la photo vote pour les images qui portent une empreinte
// proche, à la place et à la taille que ce point donnerait à la carte ; les votes concordants sont vérifiés
// par une homographie. Les photos restent dans le navigateur.
import { CELL_COUNT, COMPACT_SIZE, compactDescriptors, type FingerprintIndex } from "./fingerprints";
import {
  fitAffine,
  fitHomography,
  type Homography,
  insideQuad,
  isPlausibleCard,
  type Point,
  type PointPair,
  project,
  projectCard,
  type Quad,
  quadCenter,
} from "./geometry";
import { descriptorDistance, photoComparer, TOLERANCE } from "./compare-images";
import { exploreGrid, ghostCards } from "./explore-grid";
import { findMissedCards } from "./missed-cards";
import { inReadingOrder } from "./reading-order";
import { detectFeatures, type Features, type GrayImage } from "./sift";

export type CardMatch = {
  /** Fichier de public/card-images/. */
  image: string;
  /** Ressemblance avec la meilleure image trouvée au même endroit (1 = elle-même). */
  similarity: number;
  /** Ce que le tampon et le numéro lus sur la photo disent de cette image (logarithme de probabilité) ; absent : non lus. */
  evidence?: number;
};

/** Image possible pour une carte montrée du doigt ; `score` : part de ses détails retrouvés sur la photo. */
export type SuggestedImage = { image: string; score: number; /** Coins de la carte selon cette image. */ quad: Quad };

export type DetectedCard = {
  /** Coins dans la photo, en pixels. */
  quad: Quad;
  /** Images possibles, la plus ressemblante d'abord : les tirages d'une même carte se ressemblent beaucoup. */
  matches: CardMatch[];
};

/** `guesses` : images possibles, la plus ressemblante d'abord ; aucune pour une carte trop floue. */
export type MissedSpot = { quad: Quad; guesses: SuggestedImage[] };

export type Recognition = {
  cards: DetectedCard[];
  /** Places où une carte semble présente sans avoir été reconnue. */
  missed: MissedSpot[];
};

type Vote = { photo: number; reference: number; cx: number; cy: number; size: number; turn: number };
/** `details` : détails de la photo sur lesquels la carte s'appuie, et leur place (`points`) ; `inliers` : leur nombre. */
type Candidate = { image: number; homography: Homography; quad: Quad; inliers: number; details: ReadonlySet<string>; points: Point[] };

const PHOTO_POINTS = 12_000;
/** Exigence de la recherche : sévère sur une photo entière, souple là où l'on sait qu'il y a une carte. */
type Demand = {
  probedCells: number;
  neighbours: number;
  /** Carré de la distance entre deux empreintes d'un même détail, en octets signés. */
  maxDistance: number;
  minVotes: number;
  minInliers: number;
};
const WHOLE_PHOTO: Demand = { probedCells: 4, neighbours: 16, maxDistance: 6_500, minVotes: 5, minInliers: 8 };
const ONE_CARD: Demand = { probedCells: 8, neighbours: 32, maxDistance: 9_000, minVotes: 4, minInliers: 5 };
/** Détails concordants à partir desquels une carte ne peut plus être un hasard. */
const SURE_INLIERS = 12;
/** Deux vraies cartes voisines ne partagent aucun détail ; une carte imaginée en reprend au moins 40 %. */
const MAX_REUSED_DETAILS = 0.25;
/** Décalage de deux cartes en éventail, en largeurs de carte ; en dessous, ce sont deux cadres d'une même carte. */
const MIN_SHIFT = 0.12;
/** Détails à moins de tant de largeurs de carte d'un détail d'une autre : 5 % chez une vraie carte cachée, 25 % et plus chez une fausse. */
const MIXED_REACH = 0.08;
const MAX_MIXED_DETAILS = 0.2;
const SAME_SIZE = 1.25;
const SAME_TURN = 0.35;
const MIN_CARD_SIZE = 50;
/** En dessous, le décor a voté par hasard : une carte minuscule et floue obtient déjà le double. */
const MIN_RESEMBLANCE = 0.015;
const RANSAC_ROUNDS = 80;
/** Dessins comparés de près à une même place : au plus tant, et assez ressemblants par rapport au premier. */
const MAX_RIVALS = 5;
const MIN_RIVAL_SHARE = 0.4;
/** Avance laissée au dessin le plus ressemblant : un autre ne passe devant que s'il est nettement mieux reconnu. */
const FAVOURITE_LEAD = 1.1;

const widthOf = ([left, right]: Quad) => Math.hypot(right.x - left.x, right.y - left.y);
const gapInWidths = (quad: Quad, { x, y }: Point) => {
  const center = quadCenter(quad);
  return Math.hypot(center.x - x, center.y - y) / widthOf(quad);
};

function turnDistance(a: number, b: number) {
  const gap = Math.abs(a - b) % (2 * Math.PI);
  return Math.min(gap, 2 * Math.PI - gap);
}

/** Points du catalogue rangés par groupe, empreintes recopiées dans cet ordre : elles sont lues à la suite. */
function groupByCell(index: FingerprintIndex) {
  const starts = new Uint32Array(CELL_COUNT + 1);
  for (const cell of index.cells) starts[cell + 1]++;
  for (let cell = 0; cell < CELL_COUNT; cell++) starts[cell + 1] += starts[cell];
  const next = starts.slice();
  const points = new Uint32Array(index.cells.length);
  const descriptors = new Int8Array(index.descriptors.length);
  index.cells.forEach((cell, point) => {
    const slot = next[cell]++;
    points[slot] = point;
    descriptors.set(index.descriptors.subarray(point * COMPACT_SIZE, (point + 1) * COMPACT_SIZE), slot * COMPACT_SIZE);
  });
  return { starts, points, descriptors };
}

/** Groupes à parcourir pour une empreinte : les `count` plus proches d'elle. */
function nearestCells(descriptors: Int8Array, point: number, centroids: Float32Array, count: number): number[] {
  const cells: number[] = [];
  const distances: number[] = [];
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    let distance = 0;
    for (let d = 0; d < COMPACT_SIZE; d++) {
      const gap = descriptors[point * COMPACT_SIZE + d] - centroids[cell * COMPACT_SIZE + d];
      distance += gap * gap;
    }
    let slot = cells.length;
    while (slot > 0 && distances[slot - 1] > distance) slot--;
    if (slot >= count) continue;
    cells.splice(slot, 0, cell);
    distances.splice(slot, 0, distance);
    cells.length = distances.length = Math.min(cells.length, count);
  }
  return cells;
}

/** Votes des points donnés de la photo, par image du catalogue. */
function collectVotes(
  points: Iterable<number>,
  photo: Features,
  descriptors: Int8Array,
  index: FingerprintIndex,
  groups: ReturnType<typeof groupByCell>,
  { probedCells, neighbours, maxDistance }: Demand,
): Vote[][] {
  const imageOf = new Uint16Array(index.cells.length);
  index.images.forEach((_, image) => imageOf.fill(image, index.offsets[image], index.offsets[image + 1]));
  const votes: Vote[][] = index.images.map(() => []);

  for (const p of points) {
    const nearest: { reference: number; distance: number }[] = [];
    let limit = maxDistance;
    for (const cell of nearestCells(descriptors, p, index.centroids, probedCells)) {
      for (let i = groups.starts[cell]; i < groups.starts[cell + 1]; i++) {
        const distance = descriptorDistance(descriptors, p, groups.descriptors, i, limit);
        if (distance >= limit) continue;
        let slot = nearest.length;
        while (slot > 0 && nearest[slot - 1].distance > distance) slot--;
        nearest.splice(slot, 0, { reference: groups.points[i], distance });
        if (nearest.length > neighbours) nearest.pop();
        if (nearest.length === neighbours) limit = nearest[neighbours - 1].distance;
      }
    }
    for (const { reference } of nearest) {
      const image = imageOf[reference];
      const size = photo.scale[p] / index.scale[reference];
      if (size < MIN_CARD_SIZE) continue;
      const turn = photo.angle[p] - index.angle[reference];
      const dx = (0.5 - index.x[reference]) * size;
      const dy = (index.images[image].aspect / 2 - index.y[reference]) * size;
      votes[image].push({
        photo: p,
        reference,
        cx: photo.x[p] + dx * Math.cos(turn) - dy * Math.sin(turn),
        cy: photo.y[p] + dx * Math.sin(turn) + dy * Math.cos(turn),
        size,
        turn,
      });
    }
  }
  return votes;
}

function agree(a: Vote, b: Vote): boolean {
  const reach = 0.35 * a.size;
  return (
    Math.abs(a.cx - b.cx) < reach &&
    Math.abs(a.cy - b.cy) < reach &&
    a.size < 1.6 * b.size &&
    b.size < 1.6 * a.size &&
    turnDistance(a.turn, b.turn) < 0.5
  );
}

/** Groupes de votes concordants d'une image : un par exemplaire de la carte sur la photo. */
function clusterVotes(votes: Vote[], minVotes: number): Vote[][] {
  if (votes.length < minVotes) return [];
  const support = votes.map((seed) => votes.reduce((count, vote) => count + (agree(seed, vote) ? 1 : 0), 0));
  const seeds = votes.map((_, i) => i).filter((i) => support[i] >= minVotes).sort((a, b) => support[b] - support[a]);
  const used = new Set<Vote>();
  const clusters: Vote[][] = [];
  for (const seed of seeds) {
    if (used.has(votes[seed])) continue;
    const cluster = votes.filter((vote) => !used.has(vote) && agree(votes[seed], vote));
    if (cluster.length < minVotes) continue;
    clusters.push(cluster);
    for (const vote of cluster) used.add(vote);
  }
  return clusters;
}

/** Un même détail a parfois plusieurs directions, donc plusieurs points : il ne vaut qu'une preuve. */
const detailAt = ({ x, y }: Point) => `${Math.round(x)}:${Math.round(y)}`;

/** Position de la carte qui explique le plus de votes (RANSAC), ou null si trop peu s'accordent. */
function locateCard(image: number, cluster: Vote[], photo: Features, index: FingerprintIndex, { minVotes, minInliers }: Demand): Candidate | null {
  const pairs: PointPair[] = cluster.map((vote) => ({
    from: { x: index.x[vote.reference], y: index.y[vote.reference] },
    to: { x: photo.x[vote.photo], y: photo.y[vote.photo] },
  }));
  const reach = TOLERANCE * cluster[0].size;
  const supporters = (h: Homography) =>
    pairs.filter(({ from, to }) => {
      const at = project(h, from.x, from.y);
      return Math.hypot(at.x - to.x, at.y - to.y) < reach;
    });
  let best: PointPair[] = [];
  let homography: Homography | null = null;
  // Tirage pseudo-aléatoire fixe : la même photo donne toujours le même résultat.
  let state = image + 1;
  const pick = () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return pairs[(state >> 8) % pairs.length];
  };
  for (let round = 0; round < RANSAC_ROUNDS; round++) {
    const h = fitAffine([pick(), pick(), pick()]);
    if (!h) continue;
    const found = supporters(h);
    if (found.length > best.length) [best, homography] = [found, h];
  }
  if (!homography || best.length < minVotes) return null;
  // Affinage sur tous les votes d'accord ; perspective seulement avec assez de points pour la mesurer.
  for (let pass = 0; pass < 3; pass++) {
    const refined = best.length >= 12 ? fitHomography(best) : fitAffine(best);
    if (!refined) break;
    const found = supporters(refined);
    if (found.length < best.length) break;
    [best, homography] = [found, refined];
  }
  const byDetail = new Map(best.map(({ to }) => [detailAt(to), to]));
  const details = new Set(byDetail.keys());
  const { aspect } = index.images[image];
  const quad = projectCard(homography, aspect);
  return details.size >= minInliers && isPlausibleCard(quad, aspect) ? { image, homography, quad, inliers: details.size, details, points: [...byDetail.values()] } : null;
}

/** Exemplaires d'une même carte assez proches pour que leurs votes soient mêlés : cartes identiques en éventail. */
function locateCopies(image: number, cluster: Vote[], photo: Features, index: FingerprintIndex, demand: Demand): Candidate[] {
  const copies: Candidate[] = [];
  let votes = cluster;
  while (votes.length >= demand.minVotes) {
    const copy = locateCard(image, votes, photo, index, demand);
    if (!copy || (copies.length > 0 && !sameFormat(copy.quad, copies[0].quad))) break;
    copies.push(copy);
    votes = votes.filter((vote) => !copy.details.has(detailAt({ x: photo.x[vote.photo], y: photo.y[vote.photo] })));
  }
  return copies;
}

/** Images trouvées sur la photo ou à une place précise, et de quoi mesurer leur ressemblance. */
function searchPhoto(image: GrayImage, index: FingerprintIndex) {
  const photo = detectFeatures(image, PHOTO_POINTS);
  const descriptors = compactDescriptors(photo.descriptors, index);
  const groups = groupByCell(index);
  const { near, resemblance, compareDesigns } = photoComparer(photo, descriptors, index);
  const locate = (votes: Vote[][], demand: Demand) =>
    votes.flatMap((own, i) => clusterVotes(own, demand.minVotes).flatMap((cluster) => locateCopies(i, cluster, photo, index, demand)));
  return {
    everywhere: (demand: Demand) => locate(collectVotes(photo.x.keys(), photo, descriptors, index, groups, demand), demand),
    /** Seuls comptent les votes pour une carte de la taille et du sens attendus, à la place attendue. */
    at(expected: Quad, demand: Demand) {
      const center = quadCenter(expected);
      const width = widthOf(expected);
      const turn = Math.atan2(expected[1].y - expected[0].y, expected[1].x - expected[0].x);
      const votes = collectVotes(near(center.x, center.y, 0.95 * width), photo, descriptors, index, groups, demand);
      const fits = (vote: Vote) =>
        Math.hypot(vote.cx - center.x, vote.cy - center.y) < 0.4 * width &&
        vote.size < 1.4 * width &&
        width < 1.4 * vote.size &&
        turnDistance(vote.turn, turn) < 0.4;
      return locate(votes.map((own) => own.filter(fits)), demand);
    },
    score: (candidate: Candidate, { maxDistance }: Demand) => resemblance(candidate, maxDistance),
    compareDesigns,
  };
}

/** Images possibles d'une même place, la plus ressemblante d'abord ; la même image trouvée deux fois : la meilleure. */
function rankImages(candidates: Candidate[], score: (candidate: Candidate) => number, index: FingerprintIndex): SuggestedImage[] {
  const ranked = candidates
    .map((candidate) => ({ image: index.images[candidate.image].name, score: score(candidate), quad: candidate.quad }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  return ranked.filter(({ image }, i) => ranked.findIndex((other) => other.image === image) === i);
}

/**
 * Images possibles pour la carte au centre d'un morceau de photo, la plus ressemblante d'abord. Trop souple pour
 * décider seule : c'est à l'utilisateur de choisir.
 */
export function suggestImages(image: GrayImage, index: FingerprintIndex): SuggestedImage[] {
  const search = searchPhoto(image, index);
  const center = { x: image.width / 2, y: image.height / 2 };
  const candidates = search.everywhere(ONE_CARD).filter(({ quad }) => insideQuad(quad, center));
  return rankImages(candidates, (candidate) => search.score(candidate, ONE_CARD), index);
}

/** Cartes d'une même pile : leurs quatre côtés ont presque la même longueur et le même sens. */
function sameFormat(a: Quad, b: Quad): boolean {
  return a.every((corner, i) => {
    const [next, own, ownNext] = [a[(i + 1) % 4], b[i], b[(i + 1) % 4]];
    const ratio = Math.hypot(next.x - corner.x, next.y - corner.y) / Math.hypot(ownNext.x - own.x, ownNext.y - own.y);
    const turn = turnDistance(Math.atan2(next.y - corner.y, next.x - corner.x), Math.atan2(ownNext.y - own.y, ownNext.x - own.x));
    return ratio > 1 / SAME_SIZE && ratio < SAME_SIZE && turn < SAME_TURN;
  });
}

/**
 * Carte en partie sous une autre : son centre est dans le cadre de celle-ci, mais elle est décalée, au même format, et
 * dépasse assez pour montrer ses propres détails. `around` : cartes à cet endroit ; `known` : toutes celles de la photo.
 */
function isCoveredCard(candidate: Candidate, around: Candidate[], known: Candidate[]): boolean {
  const center = quadCenter(candidate.quad);
  return (
    around.every(({ quad }) => gapInWidths(quad, center) > MIN_SHIFT) &&
    around.some(({ quad }) => sameFormat(candidate.quad, quad)) &&
    !mixesDetails(candidate, known)
  );
}

/** Carte imaginée sur d'autres : ses détails sont mêlés aux leurs, alors qu'une carte cachée dépasse d'un côté. */
function mixesDetails({ quad, points }: Candidate, others: Candidate[]): boolean {
  const reach = MIXED_REACH * widthOf(quad);
  const mixed = points.filter(({ x, y }) => others.some((other) => other.points.some((point) => Math.hypot(point.x - x, point.y - y) < reach)));
  return mixed.length > MAX_MIXED_DETAILS * points.length;
}

/** Détails communs avec une carte du même format ; un coffret où l'on voit cette carte n'en est pas une version. */
const sharedDetails = ({ details, quad }: Candidate, other: Candidate) =>
  sameFormat(quad, other.quad) ? [...details].filter((detail) => other.details.has(detail)).length : 0;

/** Carte imaginée à côté d'une vraie à partir des mêmes détails de la photo : un détail n'appartient qu'à une carte. */
function reusesDetails({ details }: Candidate, stronger: Candidate[]): boolean {
  const reused = [...details].filter((detail) => stronger.some((other) => other.details.has(detail)));
  return reused.length > MAX_REUSED_DETAILS * details.size;
}

/**
 * Images d'une place, la plus ressemblante d'abord. Le dessin est choisi avant le tirage : deux cartes différentes
 * partagent parfois tout leur texte de règle, qui ne prouve alors rien.
 */
function rankPlace(place: Candidate[], search: ReturnType<typeof searchPhoto>, artworkOf: (candidate: Candidate) => number[] | undefined) {
  const voted = place
    .map((candidate) => ({ candidate, score: search.score(candidate, WHOLE_PHOTO), artwork: artworkOf(candidate) }))
    .sort((a, b) => b.score - a.score);
  // Tirages d'un même dessin : tous essayés dans le cadre du meilleur, même sans assez de votes. Sinon un cadre mal
  // posé, ou quelques détails perdus, en écarte un à tort.
  const shared = voted
    .filter(({ artwork, score }, i) => artwork && score >= MIN_RIVAL_SHARE * voted[0].score && voted.findIndex((other) => other.artwork === artwork) === i)
    .flatMap(({ candidate, artwork }) =>
      artwork!.map((image) => ({ candidate: { ...candidate, image }, score: search.score({ ...candidate, image }, WHOLE_PHOTO), artwork })),
    );
  const all = [...voted, ...shared].sort((a, b) => b.score - a.score);
  const scored = all.filter(({ candidate }, i) => all.findIndex((other) => other.candidate.image === candidate.image) === i);
  const [favourite] = scored;
  const plain = scored.map(({ candidate, score, artwork }) => ({ candidate, score, artwork, similarity: score / favourite.score }));
  // Hors des dessins connus : photo d'un coffret, où l'on voit plusieurs cartes, ou carte trop récente.
  if (!favourite.artwork) return plain;
  const rivals = scored
    .filter(({ artwork, score }, i) => artwork && score >= MIN_RIVAL_SHARE * favourite.score && scored.findIndex((other) => other.artwork === artwork) === i)
    .slice(0, MAX_RIVALS);
  if (rivals.length === 1) return plain;
  const notes = search.compareDesigns(rivals.map(({ candidate }) => candidate), ONE_CARD.maxDistance);
  notes[0] *= FAVOURITE_LEAD;
  const highest = Math.max(...notes);
  return plain
    .flatMap((entry) => {
      if (!entry.artwork) return [entry];
      const rank = rivals.findIndex(({ artwork }) => artwork === entry.artwork);
      return rank < 0 ? [] : [{ ...entry, similarity: (entry.score / rivals[rank].score) * (notes[rank] / highest) }];
    })
    .sort((a, b) => b.similarity - a.similarity);
}

/** `artworks` : images du catalogue qui portent le même dessin (langues, tirages). */
export function recognizeCards(image: GrayImage, index: FingerprintIndex, artworks: string[][]): Recognition {
  const search = searchPhoto(image, index);
  const numbers = new Map(index.images.map(({ name }, i) => [name, i]));
  const artworkByImage = new Map(
    artworks.flatMap((names) => {
      const images = names.flatMap((name) => numbers.get(name) ?? []);
      return images.map((found) => [found, images] as const);
    }),
  );
  const artworkOf = (candidate: Candidate) => artworkByImage.get(candidate.image);
  const candidates = search.everywhere(WHOLE_PHOTO).sort((a, b) => b.inliers - a.inliers);

  // Images trouvées au même endroit : tirages d'une même carte.
  const places: Candidate[][] = [];
  const covered = new Set<Candidate>();
  for (const candidate of candidates) {
    const center = quadCenter(candidate.quad);
    const around = places
      .filter(([best]) => insideQuad(best.quad, center) || insideQuad(candidate.quad, quadCenter(best.quad)))
      // Dans une pile, plusieurs cartes entourent ce point : celle qui s'appuie sur les mêmes détails d'abord.
      .sort(([a], [b]) => sharedDetails(candidate, b) - sharedDetails(candidate, a));
    const separate = !reusesDetails(candidate, places.flat()) && (around.length === 0 || isCoveredCard(candidate, around.map(([best]) => best), places.map(([best]) => best)));
    // Une pile réunit souvent des exemplaires de la même carte : la voisine est essayée aussi dans ce cadre.
    if (separate) places.push([candidate, ...around.map(([{ image: same }]) => ({ ...candidate, image: same }))]);
    else if (around.length > 0) around[0].push(candidate);
    if (separate && around.length > 0) covered.add(candidate);
  }

  const recognized = places.flatMap((place) => {
    const scored = rankPlace(place, search, artworkOf);
    const [best] = scored;
    if (best.score < MIN_RESEMBLANCE) return [];
    const matches = scored.map(({ candidate, similarity }) => ({ image: index.images[candidate.image].name, similarity }));
    return [{ quad: best.candidate.quad, inliers: best.candidate.inliers, covered: covered.has(place[0]), matches }];
  });
  const isGhost = ghostCards(
    image,
    recognized.map(({ quad }) => quad),
  );
  const cards = recognized
    // Une vraie carte posée sur une autre peut aussi manquer de bords : ses détails, eux, sont nombreux.
    .filter(({ quad, inliers, covered }) => covered || inliers >= SURE_INLIERS || !isGhost(quad))
    .map(({ quad, matches }) => ({ quad, matches }));
  const found = cards.map(({ quad }) => quad);
  const seen = exploreGrid(found, image);
  const missed = [...seen, ...findMissedCards([...found, ...seen], image)].map((quad) => ({
    quad,
    guesses: rankImages(search.at(quad, ONE_CARD), (candidate) => search.score(candidate, ONE_CARD), index),
  }));
  return { cards: inReadingOrder(cards), missed };
}
