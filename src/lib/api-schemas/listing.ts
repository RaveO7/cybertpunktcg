import { z } from "zod";
import { apiMessage as m } from "../app-error";
import { isFetchableUrl } from "../listing/public-fetch";
import { normalized } from "./common";

function fetchableUrl(address: string): URL | null {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.protocol === "http:") url.protocol = "https:";
  return isFetchableUrl(url) ? url : null;
}

/** Lien d'une annonce ; le partage d'une application l'entoure de texte (« Regarde cette annonce : https://… »). */
function listingUrl(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 4000) return null;
  const link = /https?:\/\/[^\s<>"]+/i.exec(value)?.[0];
  return fetchableUrl(link ?? `https://${value.trim()}`);
}

export const listingSchema = z.object({ link: normalized(listingUrl, m("common.invalidLink")) });

export const listingPhotoSchema = z.object({
  url: normalized((value) => (typeof value === "string" && value.length <= 4000 ? fetchableUrl(value) : null), m("common.invalidLink")),
});
