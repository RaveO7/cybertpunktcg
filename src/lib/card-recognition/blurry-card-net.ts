// Petit réseau de neurones entraîné par nous (reconnaissance/entrainer.py) : reconnaît l'illustration d'une carte trop
// petite ou trop floue pour la recherche par détails (recognize.ts).
import { z } from "zod/mini";
import { decodeSmallNet, describeImage, netHeaderSchema, normalize, scoreOutputs, type SmallNet } from "./small-net";

export const BLURRY_CARD_NET_URL = "/card-net.bin";
/** Taille de l'image lue par le réseau (LARGEUR et HAUTEUR de reconnaissance/cartes.py). */
export const NET_WIDTH = 96;
export const NET_HEIGHT = 128;

const headerSchema = z.extend(netHeaderSchema, {
  width: z.literal(NET_WIDTH),
  height: z.literal(NET_HEIGHT),
  /** Images de public/card-images/ qui portent la même illustration (langues, tirages). */
  artworks: z.array(z.array(z.string())),
});

export type BlurryCardNet = SmallNet & { artworks: string[][] };

export function decodeBlurryCardNet(buffer: ArrayBuffer): BlurryCardNet {
  const { header, net } = decodeSmallNet(
    buffer,
    (json) => headerSchema.parse(json),
    ({ width, height, artworks }) => ({ width, height, outputs: artworks.length, outputBias: false }),
  );
  return { ...net, artworks: header.artworks };
}

export type Lookalike = { images: string[]; /** 1 : identique. */ similarity: number };

/** Illustrations les plus ressemblantes d'abord ; `pixels` : carte cadrée à la taille du réseau, en RVBA. */
export function findLookalikes(net: BlurryCardNet, pixels: Uint8ClampedArray): Lookalike[] {
  const size = NET_WIDTH * NET_HEIGHT;
  const data = new Float32Array(3 * size);
  for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) data[c * size + i] = pixels[4 * i + c];
  const embedding = describeImage(net, normalize({ width: NET_WIDTH, height: NET_HEIGHT, data }));
  const norm = Math.hypot(...embedding);
  // Descriptions du catalogue de norme 1 : la note est un cosinus.
  return scoreOutputs(net, embedding)
    .map((score, row) => ({ images: net.artworks[row], similarity: score / norm }))
    .sort((a, b) => b.similarity - a.similarity);
}
