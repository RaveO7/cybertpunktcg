import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { readJsonBody, usageEventSchema } from "@/lib/api-schemas";
import { recordUsageEvent } from "@/lib/audience/usage-events";
import { measuredVisitor, trackingDisabled } from "@/lib/audience/visitor";
import { reportError } from "@/lib/monitoring";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Événement d'usage envoyé par le navigateur (cf. specs/site/usage-events), par `sendBeacon` : anonyme, sans
 * cookie. Ouverte sans session : limitée par IP. Robots et administrateurs ignorés en silence (204).
 */
export async function POST(request: Request) {
  if (trackingDisabled()) return new NextResponse(null, { status: 204 });
  const limited = await rateLimit(clientKey(request, "usage-event"), 120, 10 * 60_000);
  if (!limited.ok) return apiError(request, "common.tooManyAttempts", 429);
  const parsed = await readJsonBody(request, usageEventSchema);
  if (!parsed.ok) return parsed.response;
  const visitor = await measuredVisitor(request);
  if (!visitor) return new NextResponse(null, { status: 204 });

  await recordUsageEvent({ ...parsed.data, device: visitor.device, signedIn: visitor.signedIn }).catch((error: unknown) =>
    reportError("usage-event", error, { name: parsed.data.name }),
  );
  return new NextResponse(null, { status: 204 });
}
