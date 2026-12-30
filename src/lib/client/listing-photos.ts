import type { Announced } from "@/lib/card-recognition/select-printings";
import { announcedPrinting } from "@/lib/listing/announced-edition";
import type { ListingPhoto } from "@/lib/listing/extension-messages";
import { api, ApiError } from "./api";
import { inBatches } from "./in-batches";

/** `lost` : photos que le site n'a pas données ; `announced` : ce que le titre de l'annonce dit du tirage. */
export type DownloadedListing = { files: File[]; lost: number; announced: Announced | null };

async function downloadPhoto(url: string, signal: AbortSignal): Promise<ListingPhoto | null> {
  try {
    return await api("/api/listing-photos/photo", { body: { url }, schema: "listingPhotoSchema", signal });
  } catch (error) {
    // Une photo refusée par le site ne doit pas perdre les autres : elle est comptée comme manquante.
    if (error instanceof ApiError && error.kind === "server") return null;
    throw error;
  }
}

/** Fichiers à analyser, dans l'ordre de l'annonce. */
export function listingFiles(title: string, photos: (ListingPhoto | null)[]): DownloadedListing {
  const files = photos.flatMap((photo, i) => {
    if (!photo) return [];
    const bytes = Uint8Array.from(atob(photo.data), (char) => char.charCodeAt(0));
    return [new File([bytes], `${title} (${i + 1})`, { type: photo.type })];
  });
  return { files, lost: photos.length - files.length, announced: announcedPrinting(title) };
}

/** Le serveur n'a pas pu lire l'annonce (site qui refuse, illisible ou sans photo) : le navigateur du membre le peut peut-être. */
export function isUnreadableListing(error: unknown): boolean {
  return error instanceof ApiError && error.kind === "server" && error.status === 422;
}

/** Photos d'une annonce lue par le serveur du site. */
export async function downloadListing(link: string, signal: AbortSignal): Promise<DownloadedListing> {
  const { title, photos } = await api("/api/listing-photos", { body: { link }, schema: "listingSchema", signal });
  return listingFiles(title, await inBatches(photos, (url) => downloadPhoto(url, signal)));
}
