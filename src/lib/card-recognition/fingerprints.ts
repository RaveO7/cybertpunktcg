// Index des empreintes du catalogue (public/card-fingerprints.bin), construit par
// scripts/generate-card-fingerprints.ts et téléchargé par le navigateur à la première évaluation.
import { z } from "zod/mini";
import { DESCRIPTOR_SIZE } from "./sift";

export const FINGERPRINTS_URL = "/card-fingerprints.bin";

/** Composantes gardées par empreinte (analyse en composantes principales) : 5 fois moins lourd, presque aussi précis. */
export const COMPACT_SIZE = 32;
/** Groupes d'empreintes proches : une recherche n'en parcourt que quelques-uns. */
export const CELL_COUNT = 256;

const headerSchema = z.object({
  /** Facteur de passage des composantes en octets signés. */
  quantization: z.number(),
  images: z.array(z.object({ name: z.string(), aspect: z.number(), count: z.number() })),
});

export type FingerprintImage = {
  /** Fichier de public/card-images/. */
  name: string;
  /** Hauteur / largeur. */
  aspect: number;
};

/** Points de toutes les images à la suite ; positions et tailles en largeurs de carte. */
export type FingerprintIndex = {
  quantization: number;
  images: FingerprintImage[];
  /** Premier point de chaque image, puis le total. */
  offsets: Uint32Array;
  mean: Float32Array;
  /** COMPACT_SIZE × DESCRIPTOR_SIZE. */
  basis: Float32Array;
  /** CELL_COUNT × COMPACT_SIZE. */
  centroids: Float32Array;
  x: Float32Array;
  y: Float32Array;
  scale: Float32Array;
  angle: Float32Array;
  cells: Uint8Array;
  descriptors: Int8Array;
};

const FLOAT_FIELDS = ["mean", "basis", "centroids"] as const;
const POSITION_UNIT = 32_768;
const SCALE_UNIT = 262_144;
const ANGLE_UNIT = 256 / (2 * Math.PI);

/** Réduit des empreintes complètes à COMPACT_SIZE octets chacune. */
export function compactDescriptors(
  descriptors: Float32Array,
  { mean, basis, quantization }: Pick<FingerprintIndex, "mean" | "basis" | "quantization">,
): Int8Array {
  const count = descriptors.length / DESCRIPTOR_SIZE;
  const out = new Int8Array(count * COMPACT_SIZE);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < COMPACT_SIZE; c++) {
      let value = 0;
      for (let d = 0; d < DESCRIPTOR_SIZE; d++) {
        value += (descriptors[i * DESCRIPTOR_SIZE + d] - mean[d]) * basis[c * DESCRIPTOR_SIZE + d];
      }
      out[i * COMPACT_SIZE + c] = Math.max(-127, Math.min(127, Math.round(value * quantization)));
    }
  }
  return out;
}

export function encodeFingerprints(index: FingerprintIndex): Uint8Array {
  const points = index.cells.length;
  const header = new TextEncoder().encode(
    JSON.stringify({
      quantization: index.quantization,
      images: index.images.map((image, i) => ({ ...image, count: index.offsets[i + 1] - index.offsets[i] })),
    }),
  );
  const headerSize = Math.ceil(header.length / 4) * 4;
  const floats = FLOAT_FIELDS.reduce((sum, field) => sum + index[field].byteLength, 0);
  const out = new Uint8Array(4 + headerSize + floats + points * (3 * 2 + 1 + 1 + COMPACT_SIZE));
  out.fill(32, 4, 4 + headerSize);
  new Uint32Array(out.buffer, 0, 1)[0] = headerSize;
  out.set(header, 4);
  let offset = 4 + headerSize;
  for (const field of FLOAT_FIELDS) {
    new Float32Array(out.buffer, offset, index[field].length).set(index[field]);
    offset += index[field].byteLength;
  }
  for (const [field, unit] of [["x", POSITION_UNIT], ["y", POSITION_UNIT], ["scale", SCALE_UNIT]] as const) {
    new Uint16Array(out.buffer, offset, points).set(index[field].map((value) => Math.min(65_535, Math.round(value * unit))));
    offset += points * 2;
  }
  out.set(index.angle.map((value) => Math.round(value * ANGLE_UNIT) & 255), offset);
  out.set(index.cells, offset + points);
  out.set(new Uint8Array(index.descriptors.buffer, index.descriptors.byteOffset, index.descriptors.length), offset + 2 * points);
  return out;
}

export function decodeFingerprints(buffer: ArrayBuffer): FingerprintIndex {
  const headerSize = new Uint32Array(buffer, 0, 1)[0];
  const header = headerSchema.parse(JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerSize))));
  const offsets = new Uint32Array(header.images.length + 1);
  header.images.forEach((image, i) => (offsets[i + 1] = offsets[i] + image.count));
  const points = offsets[header.images.length];
  let offset = 4 + headerSize;
  const floats = (length: number) => {
    const values = new Float32Array(buffer, offset, length);
    offset += values.byteLength;
    return values;
  };
  const shorts = (unit: number) => {
    const values = Float32Array.from(new Uint16Array(buffer, offset, points), (value) => value / unit);
    offset += points * 2;
    return values;
  };
  return {
    quantization: header.quantization,
    images: header.images.map(({ name, aspect }) => ({ name, aspect })),
    offsets,
    mean: floats(DESCRIPTOR_SIZE),
    basis: floats(COMPACT_SIZE * DESCRIPTOR_SIZE),
    centroids: floats(CELL_COUNT * COMPACT_SIZE),
    x: shorts(POSITION_UNIT),
    y: shorts(POSITION_UNIT),
    scale: shorts(SCALE_UNIT),
    angle: Float32Array.from(new Uint8Array(buffer, offset, points), (value) => value / ANGLE_UNIT),
    cells: new Uint8Array(buffer, offset + points, points),
    descriptors: new Int8Array(buffer, offset + 2 * points, points * COMPACT_SIZE),
  };
}
