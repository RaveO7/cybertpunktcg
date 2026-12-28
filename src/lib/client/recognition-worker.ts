// Fil d'exécution séparé : la reconnaissance d'une photo prend plusieurs secondes et figerait la page.
import { type BlurryCardNet, decodeBlurryCardNet } from "@/lib/card-recognition/blurry-card-net";
import { decodeFingerprints, type FingerprintIndex } from "@/lib/card-recognition/fingerprints";
import { decodeEditionNet, type EditionNet, type EditionReading, readEdition, weighMatches } from "@/lib/card-recognition/read-edition";
import { type CardMatch, type DetectedCard, type MissedSpot, recognizeCards, type SuggestedImage, suggestImages } from "@/lib/card-recognition/recognize";
import type { GrayImage } from "@/lib/card-recognition/sift";
import { bestLookalikes, identifyCard, mergeSuggestions } from "@/lib/card-recognition/suggest-cards";

/** Image possible d'une carte ratée, avec l'édition lue là où cette image place la carte. */
export type ReadGuess = SuggestedImage & { reading: EditionReading | null };
export type ReadSpot = Omit<MissedSpot, "guesses"> & { guesses: ReadGuess[] };

/** Premier message : fichiers téléchargés par la page, pour qu'un worker remplacé ne les redemande pas au réseau. */
export type KnownCards = { fingerprints: ArrayBuffer; net: ArrayBuffer; editionNets: ArrayBuffer[] };
export type KnownCardsMessage = { kind: "known-cards" } & KnownCards;
/**
 * « cards » : cartes d'une photo ; « identify » : nom des cartes ratées, chacune en couleurs pour le petit réseau ; « suggest » : images possibles pour la carte au centre d'un morceau de photo, avec
 * la carte seule en couleurs pour le petit réseau, dans les quatre sens.
 */
export type RecognitionRequest =
  | { kind: "cards"; image: GrayImage }
  | { kind: "identify"; spots: { guesses: ReadGuess[]; pixels: Uint8ClampedArray }[] }
  | { kind: "suggest"; image: GrayImage; turns: Uint8ClampedArray[] };
export type RecognitionReply =
  | { status: "cards"; cards: DetectedCard[]; missed: ReadSpot[] }
  | { status: "identify"; matches: (CardMatch[] | null)[] }
  | { status: "suggest"; images: string[] }
  | { status: "error"; message: string };
/** Réponse au premier message : le worker est chargé et prêt. */
export type ReadyReply = { status: "ready" };

let known: { index: FingerprintIndex; net: BlurryCardNet; editionNets: EditionNet[] } | null = null;

function recognize(request: RecognitionRequest): RecognitionReply {
  try {
    if (!known) throw new Error("Cartes connues non reçues.");
    if (request.kind === "cards") {
      const { index, editionNets } = known;
      const { cards, missed } = recognizeCards(request.image, index, known.net.artworks);
      return {
        status: "cards",
        cards: cards.map((card) => ({ ...card, matches: weighMatches(card.matches, readEdition(request.image, card.quad, editionNets), editionNets) })),
        missed: missed.map(({ quad, guesses }) => ({
          quad,
          guesses: guesses.map((guess) => ({ ...guess, reading: readEdition(request.image, guess.quad, editionNets) })),
        })),
      };
    }
    if (request.kind === "identify") {
      const { net, editionNets } = known;
      return {
        status: "identify",
        matches: request.spots.map(({ guesses, pixels }) => {
          const matches = identifyCard(net, pixels, guesses);
          // Placée par une image du même dessin : ailleurs, le tampon et le numéro seraient lus à côté.
          const placed = guesses.find(({ image }) => matches?.some((match) => match.image === image));
          return matches && weighMatches(matches, placed?.reading ?? null, editionNets);
        }),
      };
    }
    const details = suggestImages(request.image, known.index);
    return { status: "suggest", images: mergeSuggestions(details, bestLookalikes(known.net, request.turns)) };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

self.addEventListener("message", ({ data }: MessageEvent<KnownCardsMessage | RecognitionRequest>) => {
  if (data.kind !== "known-cards") {
    self.postMessage(recognize(data));
    return;
  }
  known = { index: decodeFingerprints(data.fingerprints), net: decodeBlurryCardNet(data.net), editionNets: data.editionNets.map(decodeEditionNet) };
  const ready: ReadyReply = { status: "ready" };
  self.postMessage(ready);
});
