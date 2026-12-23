import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { readJsonBody, resetPasswordSchema } from "@/lib/api-schemas";
import { resetPassword } from "@/lib/password-reset";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Nouveau mot de passe choisi depuis le lien reçu par e-mail. */
export async function POST(request: Request) {
  const limited = await rateLimit(clientKey(request, "password-reset"), 20, 15 * 60_000);
  if (!limited.ok) {
    return apiError(request, "common.tooManyAttempts", 429, { headers: { "retry-after": String(Math.ceil(limited.retryAfterMs / 1000)) } });
  }
  const parsed = await readJsonBody(request, resetPasswordSchema);
  if (!parsed.ok) return parsed.response;
  const email = await resetPassword(parsed.data.token, parsed.data.password);
  return email ? NextResponse.json({ email }) : apiError(request, "auth.resetLinkInvalid", 400);
}
