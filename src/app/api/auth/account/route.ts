import { NextResponse } from "next/server";
import { accountCurrencySchema, deleteAccountSchema, readJsonBody } from "@/lib/api-schemas";
import { sessionRequired } from "@/lib/api-response";
import { limitUserWrites } from "@/lib/rate-limit-http";
import { accountAccess } from "@/lib/oauth";
import { clearSessionCookie, deleteAccount, setAccountCurrency, userFromRequest } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Moyens de connexion du compte connecté (paramètres). */
export async function GET(request: Request) {
  const user = await userFromRequest(request);
  if (!user) return sessionRequired(request);
  return NextResponse.json(await accountAccess(user));
}

/** Suppression du compte connecté et de toutes ses données (exigée par Google Play et le RGPD). */
export async function DELETE(request: Request) {
  const user = await userFromRequest(request);
  if (!user) return sessionRequired(request);
  const limited = await limitUserWrites(request, "account-delete", user.id, 5, 10 * 60_000);
  if (limited) return limited;
  const parsed = await readJsonBody(request, deleteAccountSchema);
  if (!parsed.ok) return parsed.response;
  await deleteAccount(user.id);
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response, request);
  return response;
}

/** Monnaie d'affichage choisie sur le compte, suivie sur tous les appareils. */
export async function PATCH(request: Request) {
  const user = await userFromRequest(request);
  if (!user) return sessionRequired(request);
  const limited = await limitUserWrites(request, "account-currency", user.id, 30, 60_000);
  if (limited) return limited;
  const parsed = await readJsonBody(request, accountCurrencySchema);
  if (!parsed.ok) return parsed.response;
  return NextResponse.json({ user: await setAccountCurrency(user.id, parsed.data.currency) });
}
