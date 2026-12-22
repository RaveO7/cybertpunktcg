// Fil d'exécution séparé : la reconnaissance d'une photo prend plusieurs secondes et figerait la page.
import { decodeFingerprints, FINGERPRINTS_URL, type FingerprintIndex } from "@/lib/card-recognition/fingerprints";
import { type DetectedCard, recognizeCards } from "@/lib/card-recognition/recognize";
import type { GrayImage } from "@/lib/card-recognition/sift";

export type RecognitionReply = { status: "ok"; cards: DetectedCard[] } | { status: "error"; message: string };

let index: Promise<FingerprintIndex> | null = null;

async function loadIndex(): Promise<FingerprintIndex> {
  const response = await fetch(FINGERPRINTS_URL);
  if (!response.ok) throw new Error(`Empreintes indisponibles (${response.status}).`);
  return decodeFingerprints(await response.arrayBuffer());
}

async function recognize(image: GrayImage): Promise<RecognitionReply> {
  try {
    index ??= loadIndex();
    return { status: "ok", cards: recognizeCards(image, await index) };
  } catch (error) {
    // Échec du téléchargement : la photo suivante réessaie.
    index = null;
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

self.addEventListener("message", (event: MessageEvent<GrayImage>) => {
  void recognize(event.data).then((reply) => self.postMessage(reply));
});
