import { NextResponse } from "next/server";
import {
  applyOAuthStateCookie,
  buildAuthorizationUrl,
  createOAuthState,
  isOAuthProvider,
  oauthConfigured,
} from "@/lib/oauth";
import { userFromRequest } from "@/lib/auth";
import { apiError, sessionRequired } from "@/lib/api-response";
import { limitUserWrites } from "@/lib/rate-limit-http";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ provider: string }> };

export async function GET(request: Request, context: Context) {
  const { provider: raw } = await context.params;
  if (!isOAuthProvider(raw)) {
    return apiError(request, "auth.unknownProvider", 404);
  }
  if (!oauthConfigured(raw)) {
    return apiError(request, "auth.providerNotConfigured", 503, { values: { provider: raw === "google" ? "Google" : "Apple" } });
  }

  const url = new URL(request.url);
  const localUserId = url.searchParams.get("localUserId");
  let state: string;
  try {
    state = createOAuthState(raw, localUserId);
  } catch {
    return apiError(request, "auth.oauthIncomplete", 503);
  }
  const response = NextResponse.redirect(buildAuthorizationUrl(raw, request, state));
  applyOAuthStateCookie(response, request, state);
  return response;
}

/**
 * Départ d'une liaison au compte connecté : adresse du fournisseur à ouvrir. En POST, pour qu'un lien ou une page
 * d'un autre site ne puisse pas la lancer (le cookie de session, SameSite=Lax, n'accompagne pas un POST étranger).
 */
export async function POST(request: Request, context: Context) {
  const { provider } = await context.params;
  if (!isOAuthProvider(provider)) return apiError(request, "auth.unknownProvider", 404);
  const user = await userFromRequest(request);
  if (!user) return sessionRequired(request);
  if (!oauthConfigured(provider)) {
    return apiError(request, "auth.providerNotConfigured", 503, { values: { provider: provider === "google" ? "Google" : "Apple" } });
  }
  const limited = await limitUserWrites(request, "oauth-link", user.id, 10, 10 * 60_000);
  if (limited) return limited;
  const state = createOAuthState(provider, null, user.id);
  const response = NextResponse.json({ url: buildAuthorizationUrl(provider, request, state).toString() });
  applyOAuthStateCookie(response, request, state);
  return response;
}
