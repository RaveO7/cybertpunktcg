// Annonce envoyée par l'extension de navigateur (extension/), quand elle est installée. Sans elle, personne ne répond.
import { type ExtensionMessage, READY_MESSAGE } from "@/lib/listing/extension-messages";
import { loadResponseSchemas } from "./api";
import { type DownloadedListing, listingFiles } from "./listing-photos";

function onMessage(type: ExtensionMessage["type"], callback: (data: object) => void, signal: AbortSignal) {
  window.addEventListener(
    "message",
    ({ source, data }: MessageEvent<unknown>) => {
      if (source === window && data !== null && typeof data === "object" && "type" in data && data.type === type) callback(data);
    },
    { signal },
  );
}

/** Dit à l'extension que la page est prête ; `onLoading` : elle a une annonce, dont les photos vont arriver. */
export function announceEvaluation(onLoading: () => void, signal: AbortSignal) {
  onMessage("cptcg:listing-loading", onLoading, signal);
  window.postMessage({ type: READY_MESSAGE }, window.location.origin);
}

/** Photos de l'annonce annoncée par l'extension. */
export async function receiveExtensionListing(signal: AbortSignal): Promise<DownloadedListing> {
  const listening = new AbortController();
  const data = await new Promise<object>((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { signal: listening.signal });
    onMessage("cptcg:listing-photos", resolve, listening.signal);
  }).finally(() => listening.abort());
  const { extensionListingSchema } = await loadResponseSchemas();
  const { title, photos } = extensionListingSchema.parse(data);
  return listingFiles(title, photos);
}
