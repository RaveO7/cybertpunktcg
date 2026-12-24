import { NextResponse } from "next/server";
import { apiError, sessionRequired } from "@/lib/api-response";
import { changePasswordSchema, readJsonBody } from "@/lib/api-schemas";
import { changePassword, userFromRequest } from "@/lib/auth";
import { limitUserWrites } from "@/lib/rate-limit-http";

export const dynamic = "force-dynamic";

/** Changement de mot de passe d'un compte connecté. */
export async function PUT(request: Request) {
  const user = await userFromRequest(request);
  if (!user) return sessionRequired(request);
  const limited = await limitUserWrites(request, "password-change", user.id, 10, 15 * 60_000);
  if (limited) return limited;
  const parsed = await readJsonBody(request, changePasswordSchema);
  if (!parsed.ok) return parsed.response;
  // 400 et non 401 : la session est valable, le navigateur ne doit pas la fermer.
  if (!(await changePassword(request, user.id, parsed.data.current, parsed.data.password))) return apiError(request, "auth.wrongPassword", 400);
  return NextResponse.json({ ok: true });
}
