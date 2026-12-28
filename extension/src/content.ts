// Dans les pages du site : quand l'Évaluation est prête, lui donne les photos de l'annonce envoyée vers cet onglet ;
// quand le serveur n'a pas pu lire un lien collé, fait ouvrir l'annonce par le navigateur.
import { inBatches } from "@/lib/client/in-batches";
import { type ExtensionMessage, LINK_MESSAGE, type ListingPhoto, READY_MESSAGE } from "@/lib/listing/extension-messages";
import type { ListingPage } from "@/lib/listing/parse";
import { ask } from "./messages";
import { isReadableLink } from "./sites";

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

async function postPhotos({ title, photos }: ListingPage) {
  post({ type: "cptcg:listing-photos", title, photos: await inBatches(photos, download) });
}

let delivering = false;

async function deliver() {
  if (delivering) return;
  delivering = true;
  try {
    const listing = await ask<"take">({ type: "take" });
    if (!listing) return;
    post({ type: "cptcg:listing-loading" });
    await postPhotos(listing);
  } finally {
    delivering = false;
  }
}

let opening = false;

async function openLink(link: string) {
  // Sans réponse, la page garde le refus du serveur.
  if (opening || !isReadableLink(link)) return;
  opening = true;
  post({ type: "cptcg:listing-reading" });
  try {
    const listing = await ask<"open">({ type: "open", link });
    if (listing) await postPhotos(listing);
    else post({ type: "cptcg:listing-failed" });
  } catch (error) {
    // Extension mise à jour ou désactivée entre-temps : la page doit quand même recevoir une réponse.
    console.warn("Annonce non ouverte", error);
    post({ type: "cptcg:listing-failed" });
  } finally {
    opening = false;
  }
}

window.addEventListener("message", (event: MessageEvent<unknown>) => {
  const { data, source } = event;
  if (source !== window || data === null || typeof data !== "object" || !("type" in data)) return;
  if (data.type === READY_MESSAGE) void deliver();
  if (data.type === LINK_MESSAGE && "link" in data && typeof data.link === "string") void openLink(data.link);
});
