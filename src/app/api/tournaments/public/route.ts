import { NextResponse } from "next/server";
import { directoryQuerySchema, validateSearchParams, validationError } from "@/lib/api-schemas";
import { directoryQueryFromParams, searchDirectoryMap, searchPublicTournaments } from "@/lib/tournament/directory";

export const dynamic = "force-dynamic";

/** Annuaire public des tournois (sans compte), filtres en paramètres d'URL ; `view=map` : lieux de la carte. */
export async function GET(request: Request) {
  const parsed = validateSearchParams(directoryQuerySchema, new URL(request.url).searchParams);
  if (!parsed.ok) return validationError(request, parsed.failure);
  const query = directoryQueryFromParams(parsed.data);
  return NextResponse.json(await (parsed.data.view === "map" ? searchDirectoryMap(query) : searchPublicTournaments(query)));
}
