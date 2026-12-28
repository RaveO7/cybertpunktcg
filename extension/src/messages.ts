import type { ListingPage } from "@/lib/listing/parse";
import type { ListingPhoto } from "@/lib/listing/extension-messages";

export type SendError = "errorNotListing" | "errorUnreadable" | "errorNoPhoto";

/** Messages entre les morceaux de l'extension, avec la réponse du service worker. */
type Exchanges = {
  /** Popup : envoie l'annonce de l'onglet ouvert ; null si tout va bien. */
  send: { request: { type: "send" }; response: SendError | null };
  /** Page Évaluation : prend, une seule fois, l'annonce destinée à cet onglet. */
  take: { request: { type: "take" }; response: ListingPage | null };
  /** Page Évaluation : ouvre et lit l'annonce d'un lien collé ; null si elle n'a pas pu être lue. */
  open: { request: { type: "open"; link: string }; response: ListingPage | null };
  /** Page Évaluation : télécharge une photo ; null si le site ne la donne pas. */
  photo: { request: { type: "photo"; url: string }; response: ListingPhoto | null };
};

export type ExtensionRequest = Exchanges[keyof Exchanges]["request"];
export type ResponseTo<K extends keyof Exchanges> = Exchanges[K]["response"];

export function ask<K extends keyof Exchanges>(request: Extract<ExtensionRequest, { type: K }>): Promise<ResponseTo<K>> {
  return chrome.runtime.sendMessage<ExtensionRequest, ResponseTo<K>>(request);
}
