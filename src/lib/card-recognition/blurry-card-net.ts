// Petit réseau de neurones entraîné par nous (reconnaissance/entrainer.py) : reconnaît l'illustration d'une carte trop
// petite ou trop floue pour la recherche par détails (recognize.ts). Calculé ici même, sans bibliothèque : ses quelques
// millions d'opérations prennent moins d'une seconde sur un téléphone.
import { z } from "zod/mini";

export const BLURRY_CARD_NET_URL = "/card-net.bin";
/** Taille de l'image lue par le réseau (LARGEUR et HAUTEUR de reconnaissance/cartes.py). */
export const NET_WIDTH = 96;
export const NET_HEIGHT = 128;

const layerSchema = z.object({
  input: z.number(),
  output: z.number(),
  kernel: z.number(),
  stride: z.number(),
  /** Chaque canal filtré seul. */
  depthwise: z.boolean(),
});
const headerSchema = z.object({
  width: z.literal(NET_WIDTH),
  height: z.literal(NET_HEIGHT),
  layers: z.array(layerSchema),
  /** Taille de la description d'une carte. */
  embedding: z.number(),
  /** Images de public/card-images/ qui portent la même illustration (langues, tirages). */
  artworks: z.array(z.array(z.string())),
});

type Weights = { bias: Float32Array; weights: Float32Array };
type Layer = z.infer<typeof layerSchema> & Weights;
export type BlurryCardNet = Omit<z.infer<typeof headerSchema>, "layers"> & {
  layers: Layer[];
  dense: Weights;
  /** Description de chaque illustration, de norme 1, à la suite. */
  references: Float32Array;
};

/** Fichier écrit par reconnaissance/entrainer.py : en-tête JSON, décimaux (échelles et biais), puis poids en octets signés. */
export function decodeBlurryCardNet(buffer: ArrayBuffer): BlurryCardNet {
  const headerSize = new Uint32Array(buffer, 0, 1)[0];
  const header = headerSchema.parse(JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerSize))));
  const { layers, embedding, artworks } = header;
  let floatOffset = 4 + headerSize;
  const floats = (length: number) => {
    const values = new Float32Array(buffer, floatOffset, length);
    floatOffset += values.byteLength;
    return values;
  };
  const rows = [...layers.map(({ output }) => output), embedding, artworks.length];
  const scales = rows.map((count) => floats(count));
  const biases = rows.slice(0, -1).map((count) => floats(count));
  let byteOffset = floatOffset;
  const weightsOf = (row: number, rowSize: number) => {
    const bytes = new Int8Array(buffer, byteOffset, rows[row] * rowSize);
    byteOffset += bytes.length;
    return Float32Array.from(bytes, (value, i) => value * scales[row][Math.floor(i / rowSize)]);
  };
  const decoded = layers.map((layer, i) => ({
    ...layer,
    bias: biases[i],
    weights: weightsOf(i, (layer.depthwise ? 1 : layer.input) * layer.kernel ** 2),
  }));
  const shrink = layers.reduce((product, { stride }) => product * stride, 1);
  const lastSize = layers[layers.length - 1].output * (header.width / shrink) * (header.height / shrink);
  const dense = { bias: biases[layers.length], weights: weightsOf(layers.length, lastSize) };
  return { ...header, layers: decoded, dense, references: weightsOf(rows.length - 1, embedding) };
}

type Maps = { width: number; height: number; data: Float32Array };

function convolve({ width, height, data }: Maps, { input, output, kernel, stride, depthwise, bias, weights }: Layer): Maps {
  const outWidth = Math.ceil(width / stride);
  const outHeight = Math.ceil(height / stride);
  const size = outWidth * outHeight;
  const out = new Float32Array(output * size);
  const pad = kernel >> 1;
  for (let o = 0; o < output; o++) {
    const target = out.subarray(o * size, (o + 1) * size).fill(bias[o]);
    const sources = depthwise ? 1 : input;
    for (let s = 0; s < sources; s++) {
      const start = (depthwise ? o : s) * width * height;
      for (let ky = 0; ky < kernel; ky++) {
        for (let kx = 0; kx < kernel; kx++) {
          const weight = weights[((o * sources + s) * kernel + ky) * kernel + kx];
          for (let y = 0; y < outHeight; y++) {
            const row = y * stride + ky - pad;
            if (row < 0 || row >= height) continue;
            for (let x = 0; x < outWidth; x++) {
              const column = x * stride + kx - pad;
              if (column >= 0 && column < width) target[y * outWidth + x] += weight * data[start + row * width + column];
            }
          }
        }
      }
    }
  }
  for (let i = 0; i < out.length; i++) if (out[i] < 0) out[i] = 0;
  return { width: outWidth, height: outHeight, data: out };
}

/** Couleurs centrées et réduites : une photo sombre ou délavée donne les mêmes valeurs qu'une bonne photo. */
function normalize(pixels: Uint8ClampedArray): Maps {
  const size = NET_WIDTH * NET_HEIGHT;
  const data = new Float32Array(3 * size);
  for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) data[c * size + i] = pixels[4 * i + c];
  const mean = data.reduce((sum, value) => sum + value, 0) / data.length;
  const deviation = Math.sqrt(data.reduce((sum, value) => sum + (value - mean) ** 2, 0) / data.length);
  return { width: NET_WIDTH, height: NET_HEIGHT, data: data.map((value) => (value - mean) / (deviation + 8)) };
}

export type Lookalike = { images: string[]; /** 1 : identique. */ similarity: number };

/** Illustrations les plus ressemblantes d'abord ; `pixels` : carte cadrée à la taille du réseau, en RVBA. */
export function findLookalikes(net: BlurryCardNet, pixels: Uint8ClampedArray): Lookalike[] {
  const { data } = net.layers.reduce(convolve, normalize(pixels));
  const embedding = net.dense.bias.map((bias, row) =>
    data.reduce((sum, value, i) => sum + value * net.dense.weights[row * data.length + i], bias),
  );
  const norm = Math.hypot(...embedding);
  return net.artworks
    .map((images, row) => ({
      images,
      similarity: embedding.reduce((sum, value, i) => sum + value * net.references[row * net.embedding + i], 0) / norm,
    }))
    .sort((a, b) => b.similarity - a.similarity);
}
