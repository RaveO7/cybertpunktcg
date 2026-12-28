// Annonce envoyée par l'extension de navigateur (extension/), quand elle est installée. Sans elle, personne ne répond.
import { type ExtensionMessage, LINK_MESSAGE, READY_MESSAGE } from "@/lib/listing/extension-messages";
import { loadResponseSchemas } from "./api";
import { type DownloadedListing, listingFiles } from "./listing-photos";

/** L'extension répond aussitôt ; au-delà, elle n'est pas installée, est trop ancienne ou ne lit pas ce site. */
const ANSWER_TIMEOUT_MS = 500;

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

async function readPhotos(data: object): Promise<DownloadedListing> {
  const { extensionListingSchema } = await loadResponseSchemas();
  const { title, photos } = extensionListingSchema.parse(data);
  return listingFiles(title, photos);
}

/** Photos de l'annonce annoncée par l'extension. */
export async function receiveExtensionListing(signal: AbortSignal): Promise<DownloadedListing> {
  const listening = new AbortController();
  const data = await new Promise<object>((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { signal: listening.signal });
    onMessage("cptcg:listing-photos", resolve, listening.signal);
  }).finally(() => listening.abort());
  return readPhotos(data);
}

/** Fait lire une annonce par l'extension, dans un onglet du membre ; null si elle ne répond pas ou n'y arrive pas. */
export async function readWithExtension(link: string, signal: AbortSignal): Promise<DownloadedListing | null> {
  const listening = new AbortController();
  const data = await new Promise<object | null>((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { signal: listening.signal });
    const absent = setTimeout(() => resolve(null), ANSWER_TIMEOUT_MS);
    // Pas de délai ensuite : le membre a peut-être un contrôle à passer, et l'extension a sa propre limite.
    onMessage("cptcg:listing-reading", () => clearTimeout(absent), listening.signal);
    onMessage("cptcg:listing-failed", () => resolve(null), listening.signal);
    onMessage("cptcg:listing-photos", resolve, listening.signal);
    window.postMessage({ type: LINK_MESSAGE, link }, window.location.origin);
  }).finally(() => listening.abort());
  return data && readPhotos(data);
}
