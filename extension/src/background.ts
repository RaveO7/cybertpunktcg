// Service worker : lit l'annonce, ouvre la page Évaluation et télécharge les photos à sa demande. Il peut être
// arrêté à tout moment par le navigateur : l'annonce en attente est gardée dans chrome.storage.session.
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import { EVALUATION_PATH } from "@/lib/listing/extension-messages";
import { parseListing, type ListingPage } from "@/lib/listing/parse";
import type { ExtensionRequest, ResponseTo } from "./messages";
import { readPage } from "./read-page";
import { isListingPage, isPhotoUrl } from "./sites";

/** Origine du site, gravée par scripts/build-extension.ts. */
declare const SITE_ORIGIN: string;

const PHOTO_TIMEOUT_MS = 20_000;

async function readTab(tabId: number): Promise<string | null> {
  try {
    const [frame] = await chrome.scripting.executeScript({ target: { tabId }, func: readPage });
    return frame.result ?? null;
  } catch (error) {
    // Réseau coupé ou onglet fermé pendant la lecture : la popup propose de recharger la page.
    console.warn("Annonce illisible", error);
    return null;
  }
}

async function send(): Promise<ResponseTo<"send">> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  // Sans adresse : page interne du navigateur, que l'extension n'a pas le droit de lire.
  if (!tab?.id || !tab.url || !isListingPage(new URL(tab.url))) return "errorNotListing";
  const html = await readTab(tab.id);
  if (html === null) return "errorUnreadable";
  const { title, photos } = parseListing(html, new URL(tab.url));
  const listing: ListingPage = { title, photos: photos.filter(isPhotoUrl) };
  if (listing.photos.length === 0) return "errorNoPhoto";

  const language = chrome.i18n.getUILanguage().slice(0, 2);
  const locale = isLocale(language) ? language : DEFAULT_LOCALE;
  const opened = await chrome.tabs.create({ url: `${SITE_ORIGIN}/${locale}${EVALUATION_PATH}`, index: tab.index + 1 });
  await chrome.storage.session.set({ [String(opened.id)]: listing });
  return null;
}

async function take(tabId: number | undefined): Promise<ResponseTo<"take">> {
  const key = String(tabId);
  const stored = await chrome.storage.session.get<Record<string, ListingPage>>(key);
  await chrome.storage.session.remove(key);
  return stored[key] ?? null;
}

function toBase64(photo: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error ?? new Error("Photo illisible"));
    reader.readAsDataURL(photo);
  });
}

async function downloadPhoto(url: string): Promise<ResponseTo<"photo">> {
  if (!isPhotoUrl(url)) return null;
  try {
    const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
    const photo = await response.blob();
    return response.ok && photo.type.startsWith("image/") ? { type: photo.type, data: await toBase64(photo) } : null;
  } catch (error) {
    // Une photo perdue ne doit pas perdre les autres : la page la compte comme manquante.
    console.warn("Photo non téléchargée", error);
    return null;
  }
}

function answer(request: ExtensionRequest, tabId: number | undefined) {
  switch (request.type) {
    case "send":
      return send();
    case "take":
      return take(tabId);
    case "photo":
      return downloadPhoto(request.url);
  }
}

chrome.runtime.onMessage.addListener((request: ExtensionRequest, sender, sendResponse) => {
  answer(request, sender.tab?.id).then(sendResponse, (error: unknown) => {
    console.error("Extension", request.type, error);
    // Sans réponse, l'appelant attendrait toujours.
    sendResponse(request.type === "send" ? "errorUnreadable" : null);
  });
  return true;
});
