// Fil d'exécution séparé : la reconnaissance d'une photo prend plusieurs secondes et figerait la page.
import { decodeFingerprints, FINGERPRINTS_URL, type FingerprintIndex } from "@/lib/card-recognition/fingerprints";
import { type Recognition, recognizeCards, suggestImages } from "@/lib/card-recognition/recognize";
import type { GrayImage } from "@/lib/card-recognition/sift";

/** « cards » : cartes d'une photo ; « suggest » : images possibles pour la carte au centre d'un morceau de photo. */
export type RecognitionRequest = { kind: "cards" | "suggest"; image: GrayImage };
export type RecognitionReply =
  | ({ status: "cards" } & Recognition)
  | { status: "suggest"; images: string[] }
  | { status: "error"; message: string };

let index: Promise<FingerprintIndex> | null = null;

async function loadIndex(): Promise<FingerprintIndex> {
  const response = await fetch(FINGERPRINTS_URL);
  if (!response.ok) throw new Error(`Empreintes indisponibles (${response.status}).`);
  return decodeFingerprints(await response.arrayBuffer());
}

async function recognize({ kind, image }: RecognitionRequest): Promise<RecognitionReply> {
  try {
    index ??= loadIndex();
    const fingerprints = await index;
    return kind === "cards"
      ? { status: "cards", ...recognizeCards(image, fingerprints) }
      : { status: "suggest", images: suggestImages(image, fingerprints) };
  } catch (error) {
    // Échec du téléchargement : la photo suivante réessaie.
    index = null;
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

self.addEventListener("message", (event: MessageEvent<RecognitionRequest>) => {
  void recognize(event.data).then((reply) => self.postMessage(reply));
});
