import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { outboundClickSchema, readJsonBody } from "@/lib/api-schemas";
import { deviceOf, isBot } from "@/lib/audience/classify";
import { recordOutboundClick } from "@/lib/audience/outbound-clicks";
import { readSessionToken, userFromSessionToken } from "@/lib/auth";
import { reportError } from "@/lib/monitoring";
import { prisma } from "@/lib/prisma";
import { clientIp, clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Clic sur un lien d'achat CardNexus (cf. specs/site/outbound-clicks), envoyé par `sendBeacon` : anonyme comme les
 * pages vues de /api/stats/view, mêmes exclusions (robots, administrateurs) et même interrupteur.
 */
export async function POST(request: Request) {
  if (process.env.AUDIENCE_TRACKING === "off") return new NextResponse(null, { status: 204 });
  const limited = await rateLimit(clientKey(request, "outbound-click"), 60, 10 * 60_000);
  if (!limited.ok) return apiError(request, "common.tooManyAttempts", 429);
  const parsed = await readJsonBody(request, outboundClickSchema);
  if (!parsed.ok) return parsed.response;

  const userAgent = request.headers.get("user-agent");
  if (isBot(userAgent)) return new NextResponse(null, { status: 204 });
  const token = readSessionToken(request);
  if (token && (await userFromSessionToken(token))?.role === "admin") return new NextResponse(null, { status: 204 });
  // Carte hors du catalogue : refusée (ni remplissage de la table, ni classement pollué).
  const card = "card" in parsed.data ? parsed.data.card : null;
  if (card && (await prisma.card.count({ where: { slug: card } })) === 0) return apiError(request, "common.invalidRequest", 400);

  await recordOutboundClick({
    placement: parsed.data.placement,
    card,
    locale: parsed.data.locale,
    device: deviceOf(userAgent ?? ""),
    country: request.headers.get("x-vercel-ip-country")?.toUpperCase().slice(0, 2) || null,
    ip: clientIp(request) ?? "",
    userAgent: userAgent ?? "",
  }).catch((error: unknown) => reportError("outbound-click", error));
  return new NextResponse(null, { status: 204 });
}
