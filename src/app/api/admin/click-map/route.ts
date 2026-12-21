import { NextResponse } from "next/server";
import { clickMap } from "@/lib/admin-stats/click-map";
import { apiError, errorResponse, sessionRequired } from "@/lib/api-response";
import { clickMapQuerySchema, validateSearchParams, validationError } from "@/lib/api-schemas";
import { userFromRequest } from "@/lib/auth";

// Carte des clics de /admin/statistiques/clics (cf. specs/admin/statistics), réservée aux administrateurs.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await userFromRequest(request);
  if (!user) return sessionRequired(request);
  if (user.role !== "admin") return apiError(request, "common.adminOnly", 403);
  const parsed = validateSearchParams(clickMapQuerySchema, new URL(request.url).searchParams);
  if (!parsed.ok) return validationError(request, parsed.failure);
  try {
    const { days, device, path } = parsed.data;
    return NextResponse.json(await clickMap(days, device, path), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(request, "admin-click-map", error);
  }
}
