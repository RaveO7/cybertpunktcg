// Lit l'édition d'une carte reconnue : tampon (β, Brawl Champ, Judge…), numéro (B025, α019…) et langue, seuls endroits qui
// distinguent deux tirages d'un même dessin. Un petit réseau par endroit, entraîné par reconnaissance/entrainer_editions.py.
import { z } from "zod/mini";
import { fitHomography, project, type Quad } from "./geometry";
import type { CardMatch } from "./recognize";
import type { GrayImage } from "./sift";
import { decodeSmallNet, describeImage, type Maps, netHeaderSchema, normalize, scoreOutputs, type SmallNet } from "./small-net";

export const STAMP_NET_URL = "/card-net-stamp.bin";
export const NUMBER_NET_URL = "/card-net-number.bin";
export const LANGUAGE_NET_URL = "/card-net-language.bin";

const headerSchema = z.extend(netHeaderSchema, {
  /** Rectangle à lire sur la carte : centre et taille en largeurs de carte, angle en degrés, taille de l'image lue par le réseau. */
  zone: z.object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    angle: z.number(),
    pixels: z.tuple([z.number(), z.number()]),
  }),
  /** Réponses possibles à chaque question (tampon ; préfixe, trois chiffres et suffixe ; langue). */
  questions: z.array(z.array(z.string())),
  /** Bonnes réponses de chaque image de public/card-images/, par leur rang. */
  answers: z.record(z.string(), z.array(z.number())),
});
type Header = z.infer<typeof headerSchema>;
export type EditionNet = SmallNet & Pick<Header, "zone" | "questions" | "answers">;

/** Hauteur d'une carte du catalogue pour une largeur de 1 (CARTE_H / CARTE_L de reconnaissance/editions.py). */
const CARD_ASPECT = 1023 / 733;
/** Part laissée au hasard : une lecture sûre d'elle, mais fausse, n'écarte jamais tout à fait un tirage. */
const DOUBT = 0.02;

export function decodeEditionNet(buffer: ArrayBuffer): EditionNet {
  const { header, net } = decodeSmallNet(
    buffer,
    (json) => headerSchema.parse(json),
    ({ zone: { pixels }, questions }) => ({ width: pixels[0], height: pixels[1], outputs: questions.flat().length, outputBias: true }),
  );
  const { zone, questions, answers } = header;
  return { ...net, zone, questions, answers };
}

/** Zone de la carte redressée ; chaque pixel est la moyenne de plusieurs points, comme une image réduite. */
function readZone({ width, height, data }: GrayImage, quad: Quad, { zone }: EditionNet): Maps | null {
  const corners = [[0, 0], [1, 0], [1, CARD_ASPECT], [0, CARD_ASPECT]];
  const homography = fitHomography(quad.map((to, i) => ({ from: { x: corners[i][0], y: corners[i][1] }, to })));
  if (!homography) return null;
  const cardWidth = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y);
  const [columns, rows] = zone.pixels;
  const points = Math.max(2, Math.ceil((zone.width * cardWidth) / columns));
  const angle = (zone.angle * Math.PI) / 180;
  const pixels = new Float32Array(columns * rows);
  for (let v = 0; v < rows * points; v++) {
    for (let u = 0; u < columns * points; u++) {
      const across = ((u + 0.5) / (columns * points) - 0.5) * zone.width;
      const down = ((v + 0.5) / (rows * points) - 0.5) * zone.height;
      const at = project(
        homography,
        zone.x + across * Math.cos(angle) - down * Math.sin(angle),
        zone.y + across * Math.sin(angle) + down * Math.cos(angle),
      );
      const x = Math.min(width - 1.001, Math.max(0, at.x - 0.5));
      const y = Math.min(height - 1.001, Math.max(0, at.y - 0.5));
      const corner = Math.floor(y) * width + Math.floor(x);
      const [fx, fy] = [x % 1, y % 1];
      const top = data[corner] * (1 - fx) + data[corner + 1] * fx;
      const bottom = data[corner + width] * (1 - fx) + data[corner + width + 1] * fx;
      pixels[Math.floor(v / points) * columns + Math.floor(u / points)] += ((top * (1 - fy) + bottom * fy) * 255) / points ** 2;
    }
  }
  return { width: columns, height: rows, data: pixels };
}

/** Logarithme de la probabilité de chaque réponse, question par question. */
function answerZone(net: EditionNet, zone: Maps): number[][] {
  const scores = scoreOutputs(net, describeImage(net, normalize(zone)).map((value) => Math.max(0, value)));
  let start = 0;
  return net.questions.map(({ length }) => {
    const own = scores.slice(start, (start += length));
    const best = Math.max(...own);
    const weights = own.map((score) => Math.exp(score - best));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return weights.map((weight) => Math.log(((1 - DOUBT) * weight) / total + DOUBT / length));
  });
}

/** Ce que les réseaux lisent sur une carte : logarithme de la probabilité de chaque réponse, par réseau puis par question. */
export type EditionReading = number[][][];

export function readEdition(image: GrayImage, quad: Quad, nets: EditionNet[]): EditionReading | null {
  const zones = nets.map((net) => readZone(image, quad, net));
  return zones.every((zone) => zone !== null) ? zones.map((zone, i) => answerZone(nets[i], zone)) : null;
}

/**
 * Ajoute à chaque image possible ce que le tampon, le numéro et la langue lus disent d'elle. Rien n'est ajouté si l'une d'elles est
 * inconnue des réseaux (carte ajoutée depuis l'entraînement) : la comparaison serait faussée.
 */
export function weighMatches(matches: CardMatch[], reading: EditionReading | null, nets: EditionNet[]): CardMatch[] {
  if (!reading || !matches.every(({ image }) => nets.every(({ answers }) => image in answers))) return matches;
  return matches.map((match) => ({
    ...match,
    evidence: nets.reduce(
      (sum, { answers }, net) => sum + answers[match.image].reduce((own, answer, question) => own + reading[net][question][answer], 0),
      0,
    ),
  }));
}
