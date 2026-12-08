import { NextResponse } from "next/server";
import { adminStatistics } from "@/lib/admin-stats";
import { apiError, errorResponse, sessionRequired } from "@/lib/api-response";
import { adminStatisticsQuerySchema, validateSearchParams, validationError } from "@/lib/api-schemas";
import { userFromRequest } from "@/lib/auth";

// Statistiques de /admin/statistiques (cf. specs/admin/statistics), réservées aux administrateurs.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await userFromRequest(request);
  if (!user) return sessionRequired(request);
  if (user.role !== "admin") return apiError(request, "common.adminOnly", 403);
  const parsed = validateSearchParams(adminStatisticsQuerySchema, new URL(request.url).searchParams);
  if (!parsed.ok) return validationError(request, parsed.failure);
  const { days, ...filters } = parsed.data;
  try {
    return NextResponse.json(await adminStatistics(days, new Date(), filters), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(request, "admin-statistics", error);
  }
}
