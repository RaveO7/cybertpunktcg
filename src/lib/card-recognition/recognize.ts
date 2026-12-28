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
/** `details` : détails de la photo sur lesquels la carte s'appuie ; `inliers` : leur nombre. */
type Candidate = { image: number; homography: Homography; quad: Quad; inliers: number; details: ReadonlySet<string> };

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
const MIN_CARD_SIZE = 50;
/** En dessous, le décor a voté par hasard : une carte minuscule et floue obtient déjà le double. */
const MIN_RESEMBLANCE = 0.015;
const RANSAC_ROUNDS = 80;
/** Dessins comparés de près à une même place : au plus tant, et assez ressemblants par rapport au premier. */
const MAX_RIVALS = 5;
const MIN_RIVAL_SHARE = 0.4;
/** Avance laissée au dessin le plus ressemblant : un autre ne passe devant que s'il est nettement mieux reconnu. */
const FAVOURITE_LEAD = 1.1;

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
  // Un même détail compté plusieurs fois (directions multiples) ne vaut qu'une preuve.
  const details = new Set(best.map(({ to }) => `${Math.round(to.x)}:${Math.round(to.y)}`));
  const { aspect } = index.images[image];
  const quad = projectCard(homography, aspect);
  return details.size >= minInliers && isPlausibleCard(quad, aspect) ? { image, homography, quad, inliers: details.size, details } : null;
}

/** Images trouvées sur la photo ou à une place précise, et de quoi mesurer leur ressemblance. */
function searchPhoto(image: GrayImage, index: FingerprintIndex) {
  const photo = detectFeatures(image, PHOTO_POINTS);
  const descriptors = compactDescriptors(photo.descriptors, index);
  const groups = groupByCell(index);
  const { near, resemblance, compareDesigns } = photoComparer(photo, descriptors, index);
  const locate = (votes: Vote[][], demand: Demand) =>
    votes
      .flatMap((own, i) => clusterVotes(own, demand.minVotes).map((cluster) => locateCard(i, cluster, photo, index, demand)))
      .filter((candidate) => candidate !== null);
  return {
    everywhere: (demand: Demand) => locate(collectVotes(photo.x.keys(), photo, descriptors, index, groups, demand), demand),
    /** Seuls comptent les votes pour une carte de la taille et du sens attendus, à la place attendue. */
    at(expected: Quad, demand: Demand) {
      const center = quadCenter(expected);
      const width = Math.hypot(expected[1].x - expected[0].x, expected[1].y - expected[0].y);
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
  for (const candidate of candidates) {
    const center = quadCenter(candidate.quad);
    const place = places.find(([best]) => insideQuad(best.quad, center) || insideQuad(candidate.quad, quadCenter(best.quad)));
    if (place) place.push(candidate);
    else if (!reusesDetails(candidate, places.flat())) places.push([candidate]);
  }

  const recognized = places.flatMap((place) => {
    const scored = rankPlace(place, search, artworkOf);
    const [best] = scored;
    if (best.score < MIN_RESEMBLANCE) return [];
    const matches = scored.map(({ candidate, similarity }) => ({ image: index.images[candidate.image].name, similarity }));
    return [{ quad: best.candidate.quad, inliers: best.candidate.inliers, matches }];
  });
  const isGhost = ghostCards(
    image,
    recognized.map(({ quad }) => quad),
  );
  const cards = recognized
    // Une vraie carte posée sur une autre peut aussi manquer de bords : ses détails, eux, sont nombreux.
    .filter(({ quad, inliers }) => inliers >= SURE_INLIERS || !isGhost(quad))
    .map(({ quad, matches }) => ({ quad, matches }));
  const found = cards.map(({ quad }) => quad);
  const seen = exploreGrid(found, image);
  const missed = [...seen, ...findMissedCards([...found, ...seen], image)].map((quad) => ({
    quad,
    guesses: rankImages(search.at(quad, ONE_CARD), (candidate) => search.score(candidate, ONE_CARD), index),
  }));
  return { cards: inReadingOrder(cards), missed };
}
