import { z } from "zod";
import { apiMessage as m } from "../app-error";
import { findLink } from "../listing/find-link";
import { isFetchableUrl } from "../listing/public-fetch";
import { normalized } from "./common";

function fetchableUrl(address: string): URL | null {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.protocol === "http:") url.protocol = "https:";
  return isFetchableUrl(url) ? url : null;
}

/** Lien d'une annonce, seul ou au milieu d'un texte partagé. */
function listingUrl(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 4000) return null;
  return fetchableUrl(findLink(value) ?? `https://${value.trim()}`);
}

export const listingSchema = z.object({ link: normalized(listingUrl, m("common.invalidLink")) });

export const listingPhotoSchema = z.object({
  url: normalized((value) => (typeof value === "string" && value.length <= 4000 ? fetchableUrl(value) : null), m("common.invalidLink")),
});
