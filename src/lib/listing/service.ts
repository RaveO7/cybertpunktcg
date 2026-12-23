import { fail } from "@/lib/app-error";
import { parseListing, type ListingPage } from "./parse";
import { fetchPublic, type PublicFetch, type PublicResponse } from "./public-fetch";

const MAX_PAGE_BYTES = 8_000_000;
/** Vercel refuse les réponses de plus de 4,5 Mo ; le base64 grossit la photo d'un tiers. */
const MAX_PHOTO_BYTES = 3_300_000;

/** Formats lus par les navigateurs, reconnus à leur contenu : le type annoncé par le site n'est pas une preuve. */
function photoType(body: Buffer): string | null {
  if (body.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (body.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "image/png";
  if (body.toString("latin1", 0, 4) === "RIFF" && body.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (body.toString("latin1", 4, 12) === "ftypavif") return "image/avif";
  return null;
}

/** Garde la cause dans les journaux : le membre ne voit qu'un message simple. Nom du site seulement, pas l'annonce. */
function logRefusal(url: URL, response: Exclude<PublicResponse, { status: "ok" }>) {
  console.warn("Annonce non lue", { host: url.hostname, cause: response.status === "http" ? response.code : response.reason });
}

/** Titre et adresses des photos d'une annonce. */
export async function readListing(url: URL, fetchPage: PublicFetch = fetchPublic): Promise<ListingPage> {
  const page = await fetchPage(url, { accept: "text/html,application/xhtml+xml", maxBytes: MAX_PAGE_BYTES });
  if (page.status !== "ok") logRefusal(url, page);
  if (page.status === "http" && (page.code === 404 || page.code === 410)) fail("listing.notFound", 404);
  // Protection contre les robots : on la respecte, le membre peut donner ses captures d'écran.
  if (page.status === "http" && [401, 403, 429].includes(page.code)) fail("listing.refused", 422);
  if (page.status !== "ok") fail("listing.unreachable", 422);
  const listing = parseListing(page.body.toString("utf8"), page.url);
  if (listing.photos.length === 0) fail("listing.noPhoto", 422);
  return listing;
}

/** Photo d'une annonce, en base64 : le navigateur n'a pas le droit de lire lui-même les images d'un autre site. */
export async function readListingPhoto(url: URL, fetchPhoto: PublicFetch = fetchPublic): Promise<{ type: string; data: string }> {
  const photo = await fetchPhoto(url, { accept: "image/avif,image/webp,image/png,image/jpeg", maxBytes: MAX_PHOTO_BYTES });
  if (photo.status !== "ok") logRefusal(url, photo);
  const type = photo.status === "ok" ? photoType(photo.body) : null;
  if (photo.status !== "ok" || !type) fail("listing.photoUnavailable", 422);
  return { type, data: photo.body.toString("base64") };
}
