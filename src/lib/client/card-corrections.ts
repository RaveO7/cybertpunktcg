import { ApiError, api } from "./api";

type Correction = { id: string; foundPrintingId: string | null; correctPrintingId: string };

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Envoie une carte corrigée et son morceau de photo, en arrière-plan : un échec ne gêne pas l'évaluation. */
export function sendCorrection(correction: Correction, crop: Blob) {
  toBase64(crop)
    .then((encoded) => api("/api/card-corrections", { body: { ...correction, crop: encoded } }))
    .catch((error: unknown) => {
      // Hors ligne : la correction reste valable dans la page, seul son envoi est perdu.
      if (!(error instanceof ApiError && error.kind === "offline")) reportError(error);
    });
}
