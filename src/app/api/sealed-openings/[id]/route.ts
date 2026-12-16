import { NextResponse } from "next/server";
import { requireUser } from "@/lib/catalog";
import { cancelOpening, updateOpening } from "@/lib/sealed-opening/service";
import { readJsonBody, updateOpeningSchema } from "@/lib/api-schemas";
import { limitUserWrites } from "@/lib/rate-limit-http";
import { errorResponse, sessionRequired } from "@/lib/api-response";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Corrige la date ou le contenu d'une ouverture. */
export async function PATCH(request: Request, context: Context) {
  const user = await requireUser(request);
  if (!user) return sessionRequired(request);
  const limited = await limitUserWrites(request, "sealed-openings", user.id, 120, 60_000);
  if (limited) return limited;
  const { id } = await context.params;
  const parsed = await readJsonBody(request, updateOpeningSchema);
  if (!parsed.ok) return parsed.response;
  try {
    return NextResponse.json(await updateOpening(user.id, id, parsed.data));
  } catch (error) {
    return errorResponse(request, "sealed-update", error);
  }
}

/** Annule une ouverture : le produit revient dans la collection. */
export async function DELETE(request: Request, context: Context) {
  const user = await requireUser(request);
  if (!user) return sessionRequired(request);
  const limited = await limitUserWrites(request, "sealed-openings", user.id, 120, 60_000);
  if (limited) return limited;
  const { id } = await context.params;
  try {
    return NextResponse.json(await cancelOpening(user.id, id));
  } catch (error) {
    return errorResponse(request, "sealed-cancel", error);
  }
}
