// Dans les pages du site : quand l'Évaluation est prête, lui donne les photos de l'annonce envoyée vers cet onglet.
import { inBatches } from "@/lib/client/in-batches";
import { type ExtensionMessage, type ListingPhoto, READY_MESSAGE } from "@/lib/listing/extension-messages";
import { ask } from "./messages";

function post(message: ExtensionMessage) {
  window.postMessage(message, location.origin);
}

async function download(url: string): Promise<ListingPhoto | null> {
  try {
    return await ask<"photo">({ type: "photo", url });
  } catch (error) {
    // Extension mise à jour ou désactivée entre-temps : la page doit quand même recevoir une réponse.
    console.warn("Photo non reçue", error);
    return null;
  }
}

let delivering = false;

async function deliver() {
  if (delivering) return;
  delivering = true;
  try {
    const listing = await ask<"take">({ type: "take" });
    if (!listing) return;
    post({ type: "cptcg:listing-loading" });
    post({ type: "cptcg:listing-photos", title: listing.title, photos: await inBatches(listing.photos, download) });
  } finally {
    delivering = false;
  }
}

window.addEventListener("message", (event: MessageEvent<unknown>) => {
  if (event.source !== window || event.data === null || typeof event.data !== "object") return;
  if ("type" in event.data && event.data.type === READY_MESSAGE) void deliver();
});
