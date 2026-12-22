// Propositions pour une carte montrée du doigt : recherche par détails (précise, jusqu'au numéro) et petit réseau
// (reconnaît encore le dessin d'une carte trop floue) réunis.
import { type BlurryCardNet, findLookalikes, type Lookalike } from "./blurry-card-net";
import type { SuggestedImage } from "./recognize";

/** Au-dessus, la recherche par détails ne se trompe presque jamais : elle passe devant (mesuré sur de vraies photos). */
const SURE_SCORE = 0.01;
/** En dessous, le réseau ne fait que deviner. */
const MIN_SIMILARITY = 0.3;
/** Avance demandée à une carte tournée : les cartes sont presque toujours droites. */
const TURNED_PENALTY = 0.1;
const MAX_LOOKALIKES = 5;

/** `turns` : la carte seule à la taille du réseau, droite, puis tournée d'un quart, d'un demi et de trois quarts de tour. */
export function bestLookalikes(net: BlurryCardNet, turns: Uint8ClampedArray[]): Lookalike[] {
  const [upright, ...turned] = turns.map((pixels) => findLookalikes(net, pixels));
  return turned.reduce((best, other) => (other[0].similarity - TURNED_PENALTY > best[0].similarity ? other : best), upright);
}

/** Images possibles, la plus probable d'abord. */
export function mergeSuggestions(details: SuggestedImage[], lookalikes: Lookalike[]): string[] {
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
