import { NextResponse } from "next/server";
import { cleanParams } from "@/components/public/directory-params";
import { readJsonBody, savedDirectoryFiltersSchema } from "@/lib/api-schemas";
import { errorResponse, sessionRequired } from "@/lib/api-response";
import { requireUser } from "@/lib/catalog";
import { limitUserWrites } from "@/lib/rate-limit-http";
import { saveDirectoryFilters } from "@/lib/tournament/saved-filters";

export const dynamic = "force-dynamic";

/** Mémorise les filtres de l'annuaire des tournois du compte (remis à la prochaine ouverture de /tournois). */
export async function PUT(request: Request) {
  const user = await requireUser(request);
  if (!user) return sessionRequired(request);
  const limited = await limitUserWrites(request, "tournament-filters", user.id, 120, 60_000);
  if (limited) return limited;
  const parsed = await readJsonBody(request, savedDirectoryFiltersSchema);
  if (!parsed.ok) return parsed.response;
  try {
    await saveDirectoryFilters(user.id, cleanParams(parsed.data.filters));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(request, "tournament-filters", error, "common.saveFailed");
  }
}
