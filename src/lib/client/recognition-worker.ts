// Fil d'exécution séparé : la reconnaissance d'une photo prend plusieurs secondes et figerait la page.
import { decodeFingerprints, type FingerprintIndex } from "@/lib/card-recognition/fingerprints";
import { type Recognition, recognizeCards, suggestImages } from "@/lib/card-recognition/recognize";
import type { GrayImage } from "@/lib/card-recognition/sift";

/** Premier message : fichier téléchargé par la page, pour qu'un worker remplacé ne le redemande pas au réseau. */
export type FingerprintsMessage = { kind: "fingerprints"; bytes: ArrayBuffer };
/** « cards » : cartes d'une photo ; « suggest » : images possibles pour la carte au centre d'un morceau de photo. */
export type RecognitionRequest = { kind: "cards" | "suggest"; image: GrayImage };
export type RecognitionReply =
  | ({ status: "cards" } & Recognition)
  | { status: "suggest"; images: string[] }
  | { status: "error"; message: string };
/** Réponse aux empreintes : le worker est chargé et prêt. */
export type ReadyReply = { status: "ready" };

let index: FingerprintIndex | null = null;

function recognize({ kind, image }: RecognitionRequest): RecognitionReply {
  try {
    if (!index) throw new Error("Empreintes non reçues.");
    return kind === "cards"
      ? { status: "cards", ...recognizeCards(image, index) }
      : { status: "suggest", images: suggestImages(image, index) };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

self.addEventListener("message", ({ data }: MessageEvent<FingerprintsMessage | RecognitionRequest>) => {
  if (data.kind !== "fingerprints") {
    self.postMessage(recognize(data));
    return;
  }
  index = decodeFingerprints(data.bytes);
  const ready: ReadyReply = { status: "ready" };
  self.postMessage(ready);
});
