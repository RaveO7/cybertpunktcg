// Construit public/card-fingerprints.bin : empreintes des images de cartes, qui servent à reconnaître les cartes
// d'une photo (page Évaluation). Fichier versionné, à relancer après un ajout ou un changement d'image (≈ 1 min) :
//   npm run fingerprints
import { fork } from "node:child_process";
import { readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import {
  CELL_COUNT,
  COMPACT_SIZE,
  compactDescriptors,
  encodeFingerprints,
  FINGERPRINTS_URL,
  type FingerprintIndex,
} from "../src/lib/card-recognition/fingerprints";
import { DESCRIPTOR_SIZE, detectFeatures, type Features } from "../src/lib/card-recognition/sift";
import { CARD_BACK_IMAGE } from "../src/lib/card-image";

const SOURCE_DIR = path.join(process.cwd(), "public", "card-images");
const OUT_FILE = path.join(process.cwd(), "public", FINGERPRINTS_URL);
const WIDTH = 360;
const POINTS_PER_IMAGE = 200;
/** Empreintes prélevées pour calculer les composantes et les groupes : assez pour être stables. */
const SAMPLE_SIZE = 20_000;

type Source = { name: string; height: number; features: Features };

async function readFeatures(name: string): Promise<Source> {
  const { data, info } = await sharp(path.join(SOURCE_DIR, name))
    .flatten()
    .resize({ width: WIDTH })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const gray = Float32Array.from(data, (value) => value / 255);
  return { name, height: info.height, features: detectFeatures({ width: info.width, height: info.height, data: gray }, POINTS_PER_IMAGE) };
}

/** Calcul réparti entre processus : c'est l'essentiel du temps. */
async function readAllFeatures(names: string[]): Promise<Source[]> {
  const processes = Math.min(4, os.availableParallelism());
  const shares = await Promise.all(
    Array.from({ length: processes }, (_, share) => {
      const child = fork(__filename, names.filter((_, i) => i % processes === share), { serialization: "advanced" });
      return new Promise<Source[]>((resolve, reject) => {
        child.on("message", (sources) => resolve(sources as Source[]));
        child.on("error", reject);
        child.on("exit", (code) => reject(new Error(`Extraction interrompue (code ${code}).`)));
      });
    }),
  );
  return names.map((_, i) => shares[i % processes][Math.floor(i / processes)]);
}

/** Processus d'extraction : reçoit ses images en arguments, renvoie leurs points. */
async function extractShare(names: string[]) {
  const sources: Source[] = [];
  for (const name of names) sources.push(await readFeatures(name));
  process.send?.(sources);
}

function concat(sources: Source[], pick: (source: Source) => Float32Array): Float32Array {
  const parts = sources.map(pick);
  const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function sample(values: Float32Array | Int8Array, size: number): Float32Array {
  const count = values.length / size;
  const kept = Math.min(count, SAMPLE_SIZE);
  const out = new Float32Array(kept * size);
  for (let i = 0; i < kept; i++) {
    const start = Math.floor((i * count) / kept) * size;
    out.set(values.subarray(start, start + size), i * size);
  }
  return out;
}

/** Composantes principales par itération de sous-espace. */
function principalComponents(rows: Float32Array) {
  const count = rows.length / DESCRIPTOR_SIZE;
  const mean = new Float32Array(DESCRIPTOR_SIZE);
  rows.forEach((value, i) => (mean[i % DESCRIPTOR_SIZE] += value / count));
  const covariance = new Float64Array(DESCRIPTOR_SIZE ** 2);
  for (let r = 0; r < count; r++) {
    for (let i = 0; i < DESCRIPTOR_SIZE; i++) {
      const a = rows[r * DESCRIPTOR_SIZE + i] - mean[i];
      for (let j = 0; j < DESCRIPTOR_SIZE; j++) covariance[i * DESCRIPTOR_SIZE + j] += (a * (rows[r * DESCRIPTOR_SIZE + j] - mean[j])) / count;
    }
  }
  let vectors: Float64Array[] = Array.from({ length: COMPACT_SIZE }, (_, c) =>
    Float64Array.from({ length: DESCRIPTOR_SIZE }, (_, d) => Math.sin((c + 1) * (d + 1))),
  );
  for (let iteration = 0; iteration < 100; iteration++) {
    const next: Float64Array[] = [];
    for (const vector of vectors) {
      const product = new Float64Array(DESCRIPTOR_SIZE);
      for (let i = 0; i < DESCRIPTOR_SIZE; i++) {
        for (let j = 0; j < DESCRIPTOR_SIZE; j++) product[i] += covariance[i * DESCRIPTOR_SIZE + j] * vector[j];
      }
      for (const other of next) {
        const dot = product.reduce((sum, value, i) => sum + value * other[i], 0);
        product.forEach((value, i) => (product[i] = value - dot * other[i]));
      }
      const norm = Math.hypot(...product);
      next.push(product.map((value) => value / norm));
    }
    vectors = next;
  }
  const basis = new Float32Array(COMPACT_SIZE * DESCRIPTOR_SIZE);
  vectors.forEach((vector, c) => basis.set(vector, c * DESCRIPTOR_SIZE));
  return { mean, basis };
}

function nearestCell(values: Float32Array | Int8Array, start: number, centroids: Float32Array): number {
  let best = 0;
  let bestDistance = Infinity;
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    let distance = 0;
    for (let d = 0; d < COMPACT_SIZE; d++) {
      const gap = values[start + d] - centroids[cell * COMPACT_SIZE + d];
      distance += gap * gap;
    }
    if (distance < bestDistance) {
      best = cell;
      bestDistance = distance;
    }
  }
  return best;
}

/** Groupes par k-moyennes, en partant d'empreintes régulièrement espacées. */
function clusterCentroids(rows: Float32Array): Float32Array {
  const count = rows.length / COMPACT_SIZE;
  const centroids = new Float32Array(CELL_COUNT * COMPACT_SIZE);
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    const start = Math.floor((cell * count) / CELL_COUNT) * COMPACT_SIZE;
    centroids.set(rows.subarray(start, start + COMPACT_SIZE), cell * COMPACT_SIZE);
  }
  for (let iteration = 0; iteration < 12; iteration++) {
    const sums = new Float64Array(centroids.length);
    const sizes = new Uint32Array(CELL_COUNT);
    for (let i = 0; i < count; i++) {
      const cell = nearestCell(rows, i * COMPACT_SIZE, centroids);
      sizes[cell]++;
      for (let d = 0; d < COMPACT_SIZE; d++) sums[cell * COMPACT_SIZE + d] += rows[i * COMPACT_SIZE + d];
    }
    sums.forEach((sum, i) => {
      const size = sizes[Math.floor(i / COMPACT_SIZE)];
      if (size > 0) centroids[i] = sum / size;
    });
  }
  return centroids;
}

async function main() {
  const names = (await readdir(SOURCE_DIR)).filter((name) => /\.(webp|png|jpe?g|avif)$/i.test(name) && name !== path.basename(CARD_BACK_IMAGE)).sort();
  const sources = await readAllFeatures(names);

  const full = concat(sources, (source) => source.features.descriptors);
  const { mean, basis } = principalComponents(sample(full, DESCRIPTOR_SIZE));
  // Empreintes de norme 1 : leurs composantes dépassent rarement 0,5.
  const quantization = 254;
  const descriptors = compactDescriptors(full, { mean, basis, quantization });
  const centroids = clusterCentroids(sample(descriptors, COMPACT_SIZE));
  const points = descriptors.length / COMPACT_SIZE;
  const offsets = new Uint32Array(sources.length + 1);
  sources.forEach((source, i) => (offsets[i + 1] = offsets[i] + source.features.count));

  const index: FingerprintIndex = {
    quantization,
    images: sources.map(({ name, height }) => ({ name, aspect: height / WIDTH })),
    offsets,
    mean,
    basis,
    centroids,
    x: concat(sources, (source) => source.features.x.map((value) => value / WIDTH)),
    y: concat(sources, (source) => source.features.y.map((value) => value / WIDTH)),
    scale: concat(sources, (source) => source.features.scale.map((value) => value / WIDTH)),
    angle: concat(sources, (source) => source.features.angle),
    cells: Uint8Array.from({ length: points }, (_, i) => nearestCell(descriptors, i * COMPACT_SIZE, centroids)),
    descriptors,
  };
  const encoded = encodeFingerprints(index);
  await writeFile(OUT_FILE, encoded);
  console.log(`Empreintes : ${sources.length} images, ${points} points, ${(encoded.length / 1e6).toFixed(1)} Mo.`);
}

(process.send ? extractShare(process.argv.slice(2)) : main()).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
