// Fil d'exécution séparé : la reconnaissance d'une photo prend plusieurs secondes et figerait la page.
import { type BlurryCardNet, decodeBlurryCardNet } from "@/lib/card-recognition/blurry-card-net";
import { decodeFingerprints, type FingerprintIndex } from "@/lib/card-recognition/fingerprints";
import { type CardMatch, type MissedSpot, type Recognition, recognizeCards, suggestImages } from "@/lib/card-recognition/recognize";
import type { GrayImage } from "@/lib/card-recognition/sift";
import { bestLookalikes, identifyCard, mergeSuggestions } from "@/lib/card-recognition/suggest-cards";

/** Premier message : fichiers téléchargés par la page, pour qu'un worker remplacé ne les redemande pas au réseau. */
export type KnownCards = { fingerprints: ArrayBuffer; net: ArrayBuffer };
export type KnownCardsMessage = { kind: "known-cards" } & KnownCards;
/**
 * « cards » : cartes d'une photo ; « identify » : nom des cartes ratées, chacune en couleurs pour le petit réseau ; « suggest » : images possibles pour la carte au centre d'un morceau de photo, avec
 * la carte seule en couleurs pour le petit réseau, dans les quatre sens.
 */
export type RecognitionRequest =
  | { kind: "cards"; image: GrayImage }
  | { kind: "identify"; spots: { guesses: MissedSpot["guesses"]; pixels: Uint8ClampedArray }[] }
  | { kind: "suggest"; image: GrayImage; turns: Uint8ClampedArray[] };
export type RecognitionReply =
  | ({ status: "cards" } & Recognition)
  | { status: "identify"; matches: (CardMatch[] | null)[] }
  | { status: "suggest"; images: string[] }
  | { status: "error"; message: string };
/** Réponse au premier message : le worker est chargé et prêt. */
export type ReadyReply = { status: "ready" };

let known: { index: FingerprintIndex; net: BlurryCardNet } | null = null;

function recognize(request: RecognitionRequest): RecognitionReply {
  try {
    if (!known) throw new Error("Cartes connues non reçues.");
    if (request.kind === "cards") return { status: "cards", ...recognizeCards(request.image, known.index) };
    if (request.kind === "identify") {
      const { net } = known;
      return { status: "identify", matches: request.spots.map(({ guesses, pixels }) => identifyCard(net, pixels, guesses)) };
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
  known = { index: decodeFingerprints(data.fingerprints), net: decodeBlurryCardNet(data.net) };
  const ready: ReadyReply = { status: "ready" };
  self.postMessage(ready);
});
