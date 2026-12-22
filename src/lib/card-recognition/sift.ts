// Points caractéristiques SIFT (Lowe, 2004) : repères d'une image reconnaissables malgré l'échelle, la rotation
// et la lumière. Écrit ici plutôt qu'avec OpenCV (≈ 10 Mo de WebAssembly) ; le même code tourne au build
// (images du catalogue) et dans le navigateur (photos), condition pour que les empreintes se comparent.

/** Niveaux de gris de 0 à 1. */
export type GrayImage = { width: number; height: number; data: Float32Array };

export const DESCRIPTOR_SIZE = 128;

/** Points d'une image, en tableaux parallèles (`count` points). */
export type Features = {
  count: number;
  x: Float32Array;
  y: Float32Array;
  scale: Float32Array;
  /** Orientation en radians. */
  angle: Float32Array;
  /** `count` × DESCRIPTOR_SIZE, de norme 1 (racine de l'histogramme : « RootSIFT »). */
  descriptors: Float32Array;
};

type Candidate = { x: number; y: number; scale: number; response: number; octave: number; layer: number };

const SCALES = 3;
const BASE_SIGMA = 1.6;
const INPUT_SIGMA = 0.5;
const CONTRAST_THRESHOLD = 0.02 / SCALES;
const EDGE_RATIO = 10;
const EDGE_LIMIT = (EDGE_RATIO + 1) ** 2 / EDGE_RATIO;
const BORDER = 5;
const MIN_OCTAVE_SIZE = 24;
const ORIENTATION_BINS = 36;
const GRID = 4;
const DIRECTIONS = 8;

function blur(image: GrayImage, sigma: number): GrayImage {
  const { width, height, data } = image;
  const radius = Math.ceil(sigma * 3);
  const kernel = new Float32Array(radius + 1);
  let sum = 0;
  for (let i = 0; i <= radius; i++) {
    kernel[i] = Math.exp(-(i * i) / (2 * sigma * sigma));
    sum += i === 0 ? kernel[i] : 2 * kernel[i];
  }
  for (let i = 0; i <= radius; i++) kernel[i] /= sum;

  const rows = new Float32Array(data.length);
  const padded = new Float32Array(width + 2 * radius);
  for (let y = 0; y < height; y++) {
    const start = y * width;
    padded.fill(data[start], 0, radius);
    padded.set(data.subarray(start, start + width), radius);
    padded.fill(data[start + width - 1], radius + width);
    for (let x = 0; x < width; x++) {
      const center = x + radius;
      let value = padded[center] * kernel[0];
      for (let i = 1; i <= radius; i++) value += (padded[center - i] + padded[center + i]) * kernel[i];
      rows[start + x] = value;
    }
  }
  // Colonnes traitées ligne par ligne : la mémoire est lue dans l'ordre.
  const out = new Float32Array(data.length);
  for (let y = 0; y < height; y++) {
    const start = y * width;
    for (let x = 0; x < width; x++) out[start + x] = rows[start + x] * kernel[0];
    for (let i = 1; i <= radius; i++) {
      const above = Math.max(0, y - i) * width;
      const below = Math.min(height - 1, y + i) * width;
      const weight = kernel[i];
      for (let x = 0; x < width; x++) out[start + x] += (rows[above + x] + rows[below + x]) * weight;
    }
  }
  return { width, height, data: out };
}

function halve(image: GrayImage): GrayImage {
  const width = image.width >> 1;
  const height = image.height >> 1;
  const data = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data[y * width + x] = image.data[2 * y * image.width + 2 * x];
  }
  return { width, height, data };
}

function difference(a: GrayImage, b: GrayImage): Float32Array {
  const out = new Float32Array(a.data.length);
  for (let i = 0; i < out.length; i++) out[i] = b.data[i] - a.data[i];
  return out;
}

function isExtremum(layers: Float32Array[], layer: number, index: number, width: number): boolean {
  const value = layers[layer][index];
  const sign = value > 0 ? 1 : -1;
  const magnitude = value * sign;
  for (let l = layer - 1; l <= layer + 1; l++) {
    const data = layers[l];
    for (let row = index - width; row <= index + width; row += width) {
      if (data[row - 1] * sign > magnitude || data[row] * sign > magnitude || data[row + 1] * sign > magnitude) return false;
    }
  }
  return true;
}

/** Position affinée entre les pixels ; null si le point est trop peu contrasté ou posé sur une arête. */
function refine(layers: Float32Array[], startLayer: number, startX: number, startY: number, width: number, height: number) {
  let layer = startLayer;
  let x = startX;
  let y = startY;
  for (let attempt = 0; attempt < 4; attempt++) {
    const i = y * width + x;
    const below = layers[layer - 1];
    const here = layers[layer];
    const above = layers[layer + 1];
    const value = here[i];
    const dx = (here[i + 1] - here[i - 1]) / 2;
    const dy = (here[i + width] - here[i - width]) / 2;
    const ds = (above[i] - below[i]) / 2;
    const dxx = here[i + 1] + here[i - 1] - 2 * value;
    const dyy = here[i + width] + here[i - width] - 2 * value;
    const dss = above[i] + below[i] - 2 * value;
    const dxy = (here[i + width + 1] - here[i + width - 1] - here[i - width + 1] + here[i - width - 1]) / 4;
    const dxs = (above[i + 1] - above[i - 1] - below[i + 1] + below[i - 1]) / 4;
    const dys = (above[i + width] - above[i - width] - below[i + width] + below[i - width]) / 4;
    // Résolution du système 3 × 3 symétrique par ses cofacteurs.
    const c00 = dyy * dss - dys * dys;
    const c01 = dxs * dys - dxy * dss;
    const c02 = dxy * dys - dxs * dyy;
    const c11 = dxx * dss - dxs * dxs;
    const c12 = dxy * dxs - dxx * dys;
    const c22 = dxx * dyy - dxy * dxy;
    const det = dxx * c00 + dxy * c01 + dxs * c02;
    if (det === 0) return null;
    const ox = -(c00 * dx + c01 * dy + c02 * ds) / det;
    const oy = -(c01 * dx + c11 * dy + c12 * ds) / det;
    const os = -(c02 * dx + c12 * dy + c22 * ds) / det;
    if (Math.abs(ox) < 0.5 && Math.abs(oy) < 0.5 && Math.abs(os) < 0.5) {
      const response = Math.abs(value + (dx * ox + dy * oy + ds * os) / 2);
      const trace = dxx + dyy;
      if (response < CONTRAST_THRESHOLD || c22 <= 0 || (trace * trace) / c22 >= EDGE_LIMIT) return null;
      return { x: x + ox, y: y + oy, layer, layerOffset: os, response };
    }
    x += Math.round(ox);
    y += Math.round(oy);
    layer += Math.round(os);
    if (layer < 1 || layer > SCALES || x < BORDER || y < BORDER || x >= width - BORDER || y >= height - BORDER) return null;
  }
  return null;
}

/** Directions dominantes du dégradé autour d'un point. */
function orientations(image: GrayImage, x: number, y: number, scale: number): number[] {
  const { width, height, data } = image;
  const sigma = 1.5 * scale;
  const radius = Math.round(3 * sigma);
  const raw = new Float32Array(ORIENTATION_BINS);
  for (let j = Math.max(1, y - radius); j <= Math.min(height - 2, y + radius); j++) {
    for (let i = Math.max(1, x - radius); i <= Math.min(width - 2, x + radius); i++) {
      const p = j * width + i;
      const gx = data[p + 1] - data[p - 1];
      const gy = data[p + width] - data[p - width];
      const weight = Math.exp(-((i - x) * (i - x) + (j - y) * (j - y)) / (2 * sigma * sigma));
      const bin = Math.round((Math.atan2(gy, gx) / (2 * Math.PI)) * ORIENTATION_BINS);
      raw[(bin + ORIENTATION_BINS) % ORIENTATION_BINS] += weight * Math.sqrt(gx * gx + gy * gy);
    }
  }
  const at = (values: Float32Array, i: number) => values[(i + ORIENTATION_BINS) % ORIENTATION_BINS];
  const smooth = raw.map((value, i) => (6 * value + 4 * (at(raw, i - 1) + at(raw, i + 1)) + at(raw, i - 2) + at(raw, i + 2)) / 16);
  const limit = 0.8 * Math.max(...smooth);
  const found: number[] = [];
  smooth.forEach((value, i) => {
    const left = at(smooth, i - 1);
    const right = at(smooth, i + 1);
    if (value < limit || value <= left || value <= right) return;
    const offset = (0.5 * (left - right)) / (left - 2 * value + right);
    found.push(((i + offset) / ORIENTATION_BINS) * 2 * Math.PI);
  });
  return found;
}

function describe(image: GrayImage, x: number, y: number, scale: number, angle: number, out: Float32Array) {
  const { width, height, data } = image;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const cell = 3 * scale;
  const radius = Math.round((cell * Math.SQRT2 * (GRID + 1)) / 2);
  const cx = Math.round(x);
  const cy = Math.round(y);
  for (let j = Math.max(1, cy - radius); j <= Math.min(height - 2, cy + radius); j++) {
    for (let i = Math.max(1, cx - radius); i <= Math.min(width - 2, cx + radius); i++) {
      const rx = ((i - x) * cos + (j - y) * sin) / cell;
      const ry = (-(i - x) * sin + (j - y) * cos) / cell;
      const column = rx + GRID / 2 - 0.5;
      const row = ry + GRID / 2 - 0.5;
      if (column <= -1 || column >= GRID || row <= -1 || row >= GRID) continue;
      const p = j * width + i;
      const gx = data[p + 1] - data[p - 1];
      const gy = data[p + width] - data[p - width];
      const magnitude = Math.sqrt(gx * gx + gy * gy) * Math.exp(-(rx * rx + ry * ry) / (GRID * GRID * 0.5));
      let turn = (Math.atan2(gy, gx) - angle) / (2 * Math.PI);
      turn -= Math.floor(turn);
      const direction = turn * DIRECTIONS;
      const c0 = Math.floor(column);
      const r0 = Math.floor(row);
      const d0 = Math.floor(direction);
      const fc = column - c0;
      const fr = row - r0;
      const fd = direction - d0;
      // Chaque pixel est réparti entre les cases voisines (2 × 2 × 2) : un petit décalage change peu l'empreinte.
      for (let r = Math.max(0, r0); r <= Math.min(GRID - 1, r0 + 1); r++) {
        const rowWeight = magnitude * (r === r0 ? 1 - fr : fr);
        for (let c = Math.max(0, c0); c <= Math.min(GRID - 1, c0 + 1); c++) {
          const weight = rowWeight * (c === c0 ? 1 - fc : fc);
          const base = (r * GRID + c) * DIRECTIONS;
          out[base + (d0 % DIRECTIONS)] += weight * (1 - fd);
          out[base + ((d0 + 1) % DIRECTIONS)] += weight * fd;
        }
      }
    }
  }
  let norm = 0;
  for (let i = 0; i < out.length; i++) norm += out[i] * out[i];
  // Plafond de 0,2 : un reflet sur la pochette ne domine pas l'empreinte.
  const cap = 0.2 * Math.sqrt(norm);
  let sum = 1e-7;
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.min(out[i], cap);
    sum += out[i];
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(out[i] / sum);
}

/** Les `limit` points les plus contrastés de l'image. */
export function detectFeatures(image: GrayImage, limit: number): Features {
  const step = 2 ** (1 / SCALES);
  const octaves: GrayImage[][] = [];
  const candidates: Candidate[] = [];
  let base = blur(image, Math.sqrt(BASE_SIGMA ** 2 - INPUT_SIGMA ** 2));

  for (let octave = 0; Math.min(base.width, base.height) >= MIN_OCTAVE_SIZE; octave++) {
    const levels = [base];
    for (let i = 1; i < SCALES + 3; i++) {
      levels.push(blur(levels[i - 1], BASE_SIGMA * step ** (i - 1) * Math.sqrt(step * step - 1)));
    }
    const layers = levels.slice(1).map((level, i) => difference(levels[i], level));
    const { width, height } = base;
    for (let layer = 1; layer <= SCALES; layer++) {
      const data = layers[layer];
      for (let y = BORDER; y < height - BORDER; y++) {
        for (let x = BORDER; x < width - BORDER; x++) {
          const index = y * width + x;
          if (Math.abs(data[index]) < CONTRAST_THRESHOLD / 2 || !isExtremum(layers, layer, index, width)) continue;
          const point = refine(layers, layer, x, y, width, height);
          if (!point) continue;
          const scale = BASE_SIGMA * step ** (point.layer + point.layerOffset);
          candidates.push({ x: point.x, y: point.y, scale, response: point.response, octave, layer: point.layer });
        }
      }
    }
    octaves.push(levels);
    base = halve(levels[SCALES]);
  }

  candidates.sort((a, b) => b.response - a.response);
  const keypoints: (Candidate & { angle: number })[] = [];
  for (const candidate of candidates) {
    if (keypoints.length >= limit) break;
    const level = octaves[candidate.octave][candidate.layer];
    for (const angle of orientations(level, Math.round(candidate.x), Math.round(candidate.y), candidate.scale)) {
      if (keypoints.length < limit) keypoints.push({ ...candidate, angle });
    }
  }

  const count = keypoints.length;
  const features: Features = {
    count,
    x: new Float32Array(count),
    y: new Float32Array(count),
    scale: new Float32Array(count),
    angle: new Float32Array(count),
    descriptors: new Float32Array(count * DESCRIPTOR_SIZE),
  };
  keypoints.forEach((point, i) => {
    const factor = 2 ** point.octave;
    const descriptor = features.descriptors.subarray(i * DESCRIPTOR_SIZE, (i + 1) * DESCRIPTOR_SIZE);
    describe(octaves[point.octave][point.layer], point.x, point.y, point.scale, point.angle, descriptor);
    features.x[i] = point.x * factor;
    features.y[i] = point.y * factor;
    features.scale[i] = point.scale * factor;
    features.angle[i] = point.angle;
  });
  return features;
}
