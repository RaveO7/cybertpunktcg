// Calcul des petits réseaux de neurones entraînés par nous (dossier reconnaissance/), sans bibliothèque : leurs quelques
// millions d'opérations prennent moins d'une seconde sur un téléphone.
import { z } from "zod/mini";

const layerSchema = z.object({
  input: z.number(),
  output: z.number(),
  kernel: z.number(),
  stride: z.number(),
  /** Chaque canal filtré seul. */
  depthwise: z.boolean(),
});
/** En-tête commun à tous les réseaux ; chacun y ajoute ses propres champs. */
export const netHeaderSchema = z.object({
  layers: z.array(layerSchema),
  /** Taille de la description d'une image, avant la dernière couche. */
  embedding: z.number(),
});

type Weights = { bias: Float32Array; weights: Float32Array };
type Layer = z.infer<typeof layerSchema> & Weights;
export type SmallNet = {
  layers: Layer[];
  dense: Weights;
  /** Dernière couche, une ligne par réponse ; sans biais pour un réseau qui compare des descriptions. */
  output: { bias: Float32Array | null; weights: Float32Array };
};

/** Forme d'un réseau, tirée de son en-tête : taille de l'image lue et nombre de réponses. */
type NetShape = { width: number; height: number; outputs: number; outputBias: boolean };

/** Fichier écrit par reconnaissance/reseau.py : en-tête JSON, décimaux (échelles et biais), puis poids en octets signés. */
export function decodeSmallNet<Header extends z.infer<typeof netHeaderSchema>>(
  buffer: ArrayBuffer,
  parseHeader: (json: unknown) => Header,
  shapeOf: (header: Header) => NetShape,
): { header: Header; net: SmallNet } {
  const headerSize = new Uint32Array(buffer, 0, 1)[0];
  const header = parseHeader(JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerSize))));
  const { layers, embedding } = header;
  const { width, height, outputs, outputBias } = shapeOf(header);
  let floatOffset = 4 + headerSize;
  const floats = (length: number) => {
    const values = new Float32Array(buffer, floatOffset, length);
    floatOffset += values.byteLength;
    return values;
  };
  const rows = [...layers.map(({ output }) => output), embedding, outputs];
  const scales = rows.map((count) => floats(count));
  const biases = (outputBias ? rows : rows.slice(0, -1)).map((count) => floats(count));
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
  const lastSize = layers[layers.length - 1].output * (width / shrink) * (height / shrink);
  const dense = { bias: biases[layers.length], weights: weightsOf(layers.length, lastSize) };
  const output = { bias: outputBias ? biases[layers.length + 1] : null, weights: weightsOf(rows.length - 1, embedding) };
  return { header, net: { layers: decoded, dense, output } };
}

export type Maps = { width: number; height: number; data: Float32Array };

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

/** Valeurs centrées et réduites : une photo sombre ou délavée donne les mêmes qu'une bonne photo. */
export function normalize(maps: Maps): Maps {
  const { data } = maps;
  const mean = data.reduce((sum, value) => sum + value, 0) / data.length;
  const deviation = Math.sqrt(data.reduce((sum, value) => sum + (value - mean) ** 2, 0) / data.length);
  return { ...maps, data: data.map((value) => (value - mean) / (deviation + 8)) };
}

/** Description d'une image normalisée, avant la dernière couche. */
export function describeImage({ layers, dense }: SmallNet, image: Maps): Float32Array {
  const { data } = layers.reduce(convolve, image);
  return dense.bias.map((bias, row) => data.reduce((sum, value, i) => sum + value * dense.weights[row * data.length + i], bias));
}

/** Note de chaque réponse pour une description. */
export function scoreOutputs({ output: { bias, weights } }: SmallNet, embedding: Float32Array): number[] {
  return Array.from({ length: weights.length / embedding.length }, (_, row) =>
    embedding.reduce((sum, value, i) => sum + value * weights[row * embedding.length + i], bias?.[row] ?? 0),
  );
}
