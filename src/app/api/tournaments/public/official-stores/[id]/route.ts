import { NextResponse } from "next/server";
import { z } from "zod";
import { officialStoreEvents } from "@/lib/official-events/directory";
import { apiError } from "@/lib/api-response";
import { listedSince } from "@/lib/tournament/directory";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Identifiant de boutique de la source officielle. */
const storeIdSchema = z.string().min(1).max(64);

/** Prochains tournois officiels d'une boutique (fenêtre de la boutique dans l'annuaire). */
export async function GET(request: Request, context: Context) {
  const id = storeIdSchema.safeParse((await context.params).id);
  if (!id.success) return apiError(request, "tournaments.notFound", 404);
  return NextResponse.json({ events: await officialStoreEvents(id.data, listedSince(new Date())) });
}
