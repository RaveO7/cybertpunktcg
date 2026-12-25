// Propositions pour une carte montrée du doigt : recherche par détails (précise, jusqu'au numéro) et petit réseau
// (reconnaît encore le dessin d'une carte trop floue ou en partie cachée) réunis.
import { type BlurryCardNet, findLookalikes, type Lookalike } from "./blurry-card-net";
import type { CardMatch, SuggestedImage } from "./recognize";

/** Au-dessus, la recherche par détails ne se trompe presque jamais : elle passe devant (mesuré sur de vraies photos). */
const SURE_SCORE = 0.01;
/** En dessous, le réseau ne fait que deviner. */
const MIN_SIMILARITY = 0.3;
/** Avance demandée à une carte tournée : les cartes sont presque toujours droites. */
const TURNED_PENALTY = 0.1;
const MAX_LOOKALIKES = 5;
/** Ressemblance qui suffit quand la recherche par détails donne le même dessin. */
const AGREED_SIMILARITY = 0.4;
/** Ressemblance et avance sur le deuxième dessin à partir desquelles le réseau, seul, ne s'est jamais trompé à l'examen. */
const SURE_SIMILARITY = 0.5;
const SURE_LEAD = 0.15;

/**
 * Carte signalée mais pas reconnue, vue de face : nommée si la recherche par détails et le réseau s'accordent, ou si le
 * réseau est sûr de lui. Il ne lit que le dessin : toutes ses éditions sont renvoyées à égalité.
 */
export function identifyCard(net: BlurryCardNet, pixels: Uint8ClampedArray, details: SuggestedImage[]): CardMatch[] | null {
  const [best, second] = findLookalikes(net, pixels);
  const agreed = best.similarity >= AGREED_SIMILARITY && details.some(({ image }) => best.images.includes(image));
  const sure = best.similarity >= SURE_SIMILARITY && best.similarity - second.similarity >= SURE_LEAD;
  return agreed || sure ? best.images.map((image) => ({ image, similarity: 1 })) : null;
}

/** `turns` : la carte seule à la taille du réseau, droite, puis tournée d'un quart, d'un demi et de trois quarts de tour. */
export function bestLookalikes(net: BlurryCardNet, turns: Uint8ClampedArray[]): Lookalike[] {
  const [upright, ...turned] = turns.map((pixels) => findLookalikes(net, pixels));
  return turned.reduce((best, other) => (other[0].similarity - TURNED_PENALTY > best[0].similarity ? other : best), upright);
}

/** Images possibles, la plus probable d'abord. */
export function mergeSuggestions(details: Pick<SuggestedImage, "image" | "score">[], lookalikes: Lookalike[]): string[] {
  const byDetails = details.map(({ image }) => image);
  const byLook = lookalikes
    .filter(({ similarity }) => similarity >= MIN_SIMILARITY)
    .slice(0, MAX_LOOKALIKES)
    .flatMap(({ images }) => {
      // Même dessin : les détails, même rares, désignent mieux l'édition.
      const seen = byDetails.filter((image) => images.includes(image));
      return [...seen, ...images.filter((image) => !seen.includes(image))];
    });
  const sure = details.length > 0 && details[0].score >= SURE_SCORE;
  return [...new Set(sure ? [...byDetails, ...byLook] : [...byLook, ...byDetails])];
}
