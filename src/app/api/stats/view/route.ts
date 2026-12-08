import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { pageViewSchema, readJsonBody } from "@/lib/api-schemas";
import { deviceOf, isBot, isExcludedPath, referrerDomain, routePath } from "@/lib/audience/classify";
import { recordPageView } from "@/lib/audience/page-views";
import { readSessionToken, userFromSessionToken } from "@/lib/auth";
import { reportError } from "@/lib/monitoring";
import { clientIp, clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Page vue du suivi d'audience maison (cf. specs/site/audience-tracking), envoyée par `sendBeacon` : anonyme,
 * sans cookie posé ni lu au-delà de la présence d'une session. Ouverte sans session : limitée par IP.
 * Robots et pages d'administration ignorés en silence (204, comme une mesure enregistrée).
 */
export async function POST(request: Request) {
  // Interrupteur : serveur des tests e2e (navigateurs émulés, comptés sinon comme des visiteurs), ou arrêt en prod.
  if (process.env.AUDIENCE_TRACKING === "off") return new NextResponse(null, { status: 204 });
  const limited = await rateLimit(clientKey(request, "page-view"), 120, 10 * 60_000);
  if (!limited.ok) return apiError(request, "common.tooManyAttempts", 429);
  const parsed = await readJsonBody(request, pageViewSchema);
  if (!parsed.ok) return parsed.response;

  // Chemin hors des pages du site : refusé (ni remplissage de la table, ni classement pollué).
  const path = routePath(parsed.data.path);
  if (!path) return apiError(request, "common.invalidRequest", 400);
  const userAgent = request.headers.get("user-agent");
  if (isBot(userAgent) || isExcludedPath(path)) return new NextResponse(null, { status: 204 });
  // Visites d'un administrateur : contrôles du site, pas de l'audience (une lecture de session, seulement si connecté).
  const token = readSessionToken(request);
  if (token && (await userFromSessionToken(token))?.role === "admin") return new NextResponse(null, { status: 204 });

  await recordPageView({
    path,
    locale: parsed.data.locale,
    referrer: referrerDomain(parsed.data.referrer, request.headers.get("host") ?? new URL(request.url).host),
    device: deviceOf(userAgent ?? ""),
    country: request.headers.get("x-vercel-ip-country")?.toUpperCase().slice(0, 2) || null,
    signedIn: token !== null,
    ip: clientIp(request) ?? "",
    userAgent: userAgent ?? "",
  }).catch((error: unknown) => reportError("page-view", error));
  return new NextResponse(null, { status: 204 });
}
