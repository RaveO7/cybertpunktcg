import { NextResponse } from "next/server";
import { apiError, errorResponse, sessionRequired } from "@/lib/api-response";
import { cardCorrectionSchema, readJsonBody } from "@/lib/api-schemas";
import { trackingDisabled } from "@/lib/audience/visitor";
import { saveCardCorrection } from "@/lib/card-corrections";
import { requireUser } from "@/lib/catalog";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Carte corrigée sur la page Évaluation. La session n'est demandée que contre les abus : le compte n'est pas
 * enregistré. Rien n'est gardé sur le serveur des tests e2e (même interrupteur que les mesures d'audience).
 */
export async function POST(request: Request) {
  if (!(await requireUser(request))) return sessionRequired(request);
  if (trackingDisabled()) return new NextResponse(null, { status: 204 });
  const limited = await rateLimit(clientKey(request, "card-correction"), 200, 10 * 60_000);
  if (!limited.ok) return apiError(request, "common.tooManyAttempts", 429);
  const parsed = await readJsonBody(request, cardCorrectionSchema);
  if (!parsed.ok) return parsed.response;
  try {
    if (!(await saveCardCorrection(parsed.data))) return apiError(request, "common.invalidRequest", 400);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(request, "card-correction", error);
  }
}
