import { api, ApiError } from "./api";

/** Photos demandées en même temps : assez pour aller vite, sans surcharger le site de l'annonce. */
const PARALLEL = 4;

async function downloadPhoto(url: string, name: string, signal: AbortSignal): Promise<File | null> {
  try {
    const { type, data } = await api("/api/listing-photos/photo", { body: { url }, schema: "listingPhotoSchema", signal });
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    return new File([bytes], name, { type });
  } catch (error) {
    // Une photo refusée par le site ne doit pas perdre les autres : elle est comptée comme manquante.
    if (error instanceof ApiError && error.kind === "server") return null;
    throw error;
  }
}

/** Photos d'une annonce, dans son ordre ; `lost` : celles que le site n'a pas données. */
export async function downloadListing(link: string, signal: AbortSignal): Promise<{ files: File[]; lost: number }> {
  const { title, photos } = await api("/api/listing-photos", { body: { link }, schema: "listingSchema", signal });
  const files: (File | null)[] = [];
  for (let start = 0; start < photos.length; start += PARALLEL) {
    const batch = photos.slice(start, start + PARALLEL);
    files.push(...(await Promise.all(batch.map((url, i) => downloadPhoto(url, `${title} (${start + i + 1})`, signal)))));
  }
  const received = files.filter((file) => file !== null);
  return { files: received, lost: files.length - received.length };
}
