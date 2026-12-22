import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { clickBatchSchema, readJsonBody } from "@/lib/api-schemas";
import { isExcludedPath, routePath } from "@/lib/audience/classify";
import { recordClicks } from "@/lib/audience/click-samples";
import { measuredVisitor, trackingDisabled } from "@/lib/audience/visitor";
import { reportError } from "@/lib/monitoring";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Lot de clics d'une page (cf. specs/site/click-map), envoyé par `sendBeacon` en quittant la page : anonyme, sans
 * cookie. Ouverte sans session : limitée par IP. Robots, administrateurs et pages d'administration ignorés (204).
 */
export async function POST(request: Request) {
  if (trackingDisabled()) return new NextResponse(null, { status: 204 });
  const limited = await rateLimit(clientKey(request, "click-batch"), 60, 10 * 60_000);
  if (!limited.ok) return apiError(request, "common.tooManyAttempts", 429);
  const parsed = await readJsonBody(request, clickBatchSchema);
  if (!parsed.ok) return parsed.response;

  const path = routePath(parsed.data.path);
  if (!path) return apiError(request, "common.invalidRequest", 400);
  if (isExcludedPath(path)) return new NextResponse(null, { status: 204 });
  const visitor = await measuredVisitor(request);
  if (!visitor) return new NextResponse(null, { status: 204 });

  await recordClicks({ ...parsed.data, path, device: visitor.device }).catch((error: unknown) =>
    reportError("click-batch", error),
  );
  return new NextResponse(null, { status: 204 });
}
