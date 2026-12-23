import { after, NextResponse } from "next/server";
import { apiError, requestLocale } from "@/lib/api-response";
import { forgotPasswordSchema, readJsonBody } from "@/lib/api-schemas";
import { hashToken } from "@/lib/auth";
import { mailConfigured } from "@/lib/mail";
import { reportError } from "@/lib/monitoring";
import { sendPasswordReset } from "@/lib/password-reset";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Demande d'un lien. La réponse est la même que le compte existe ou non. */
export async function POST(request: Request) {
  if (!mailConfigured()) return apiError(request, "auth.resetUnavailable", 503);
  const limited = await rateLimit(clientKey(request, "password-forgot"), 10, 15 * 60_000);
  if (!limited.ok) {
    return apiError(request, "common.tooManyAttempts", 429, { headers: { "retry-after": String(Math.ceil(limited.retryAfterMs / 1000)) } });
  }
  const parsed = await readJsonBody(request, forgotPasswordSchema);
  if (!parsed.ok) return parsed.response;
  const { email } = parsed.data;
  const locale = requestLocale(request);
  // 3 e-mails par adresse et par heure, compte existant ou non ; au-delà, même réponse sans envoi.
  const perEmail = await rateLimit(`password-forgot-email:${hashToken(email).slice(0, 32)}`, 3, 60 * 60_000);
  if (perEmail.ok) {
    // Après la réponse : sa durée ne révèle pas si le compte existe.
    after(() => sendPasswordReset(email, locale).catch((error) => reportError("password-forgot", error)));
  }
  return NextResponse.json({ ok: true });
}
