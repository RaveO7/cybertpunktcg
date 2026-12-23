import { NextResponse } from "next/server";
import { errorResponse, sessionRequired } from "@/lib/api-response";
import { listingPhotoSchema, readJsonBody } from "@/lib/api-schemas";
import { requireUser } from "@/lib/catalog";
import { readListingPhoto } from "@/lib/listing/service";
import { limitUserWrites } from "@/lib/rate-limit-http";

export const dynamic = "force-dynamic";

/** Une photo d'annonce, lue pour le navigateur qui va l'analyser. Rien n'est enregistré. */
export async function POST(request: Request) {
  const user = await requireUser(request);
  if (!user) return sessionRequired(request);
  // 20 annonces de 30 photos.
  const limited = await limitUserWrites(request, "listing-photo", user.id, 600, 10 * 60_000);
  if (limited) return limited;
  const parsed = await readJsonBody(request, listingPhotoSchema);
  if (!parsed.ok) return parsed.response;
  try {
    return NextResponse.json(await readListingPhoto(parsed.data.url));
  } catch (error) {
    return errorResponse(request, "listing-photo", error);
  }
}
