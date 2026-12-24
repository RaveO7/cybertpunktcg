// Annonce partagée depuis une autre application (« Partager » d'Android, `share_target` du manifeste). Le service
// worker (public/sw.js) reçoit le partage, range les photos dans un cache et ouvre l'Évaluation.

import { findLink } from "@/lib/listing/find-link";

/** Photos partagées, en attente de l'Évaluation. Même nom dans public/sw.js. */
export const SHARED_PHOTOS_CACHE = "cptcg-shared-v1";

/** `photos` : des photos ont été partagées, à prendre avec `takeSharedPhotos`. */
export type SharedListing = { link: string | null; photos: boolean };

/** Partage qui a ouvert la page ; retiré de l'adresse : recharger la page ne le relance pas. */
export function takeSharedListing(): SharedListing {
  const params = new URLSearchParams(window.location.search);
  // Android met le lien dans `text`, souvent au milieu d'une phrase ; `url` n'est rempli que par certaines applications.
  const text = params.get("url") || params.get("text");
  if (text || params.has("photos")) window.history.replaceState(window.history.state, "", window.location.pathname);
  return { link: text && (findLink(text) ?? text), photos: params.has("photos") };
}

/** Photos partagées, dans l'ordre du partage, effacées de l'appareil une fois lues ; vide si le partage s'est perdu. */
export async function takeSharedPhotos(): Promise<File[]> {
  const cache = await caches.open(SHARED_PHOTOS_CACHE);
  const files: File[] = [];
  for (const key of await cache.keys()) {
    const photo = await (await cache.match(key))?.blob();
    if (photo) files.push(new File([photo], new URL(key.url).searchParams.get("name") ?? "", { type: photo.type }));
  }
  await caches.delete(SHARED_PHOTOS_CACHE);
  return files;
}
