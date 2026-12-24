import { NextResponse } from "next/server";
import { errorResponse, sessionRequired } from "@/lib/api-response";
import { listingSchema, readJsonBody } from "@/lib/api-schemas";
import { requireUser } from "@/lib/catalog";
import { readListing } from "@/lib/listing/service";
import { limitUserWrites } from "@/lib/rate-limit-http";

export const dynamic = "force-dynamic";

/** Titre et photos d'une annonce (Leboncoin, Vinted, eBay…) à évaluer. Rien n'est enregistré. */
export async function POST(request: Request) {
  const user = await requireUser(request);
  if (!user) return sessionRequired(request);
  const limited = await limitUserWrites(request, "listing", user.id, 20, 10 * 60_000);
  if (limited) return limited;
  const parsed = await readJsonBody(request, listingSchema);
  if (!parsed.ok) return parsed.response;
  try {
    return NextResponse.json(await readListing(parsed.data.link));
  } catch (error) {
    return errorResponse(request, "listing", error);
  }
}
