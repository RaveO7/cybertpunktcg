import { NextResponse } from "next/server";
import { requireUser } from "@/lib/catalog";
import { listOpenings, openSealed } from "@/lib/sealed-opening/service";
import { openSealedSchema, readJsonBody } from "@/lib/api-schemas";
import { limitUserWrites } from "@/lib/rate-limit-http";
import { errorResponse, sessionRequired } from "@/lib/api-response";

export const dynamic = "force-dynamic";

/** Journal des ouvertures du compte connecté. */
export async function GET(request: Request) {
  const user = await requireUser(request);
  if (!user) return sessionRequired(request);
  return NextResponse.json({ openings: await listOpenings(user.id) });
}

/** Ouvre un exemplaire d'une ligne de la collection. */
export async function POST(request: Request) {
  const user = await requireUser(request);
  if (!user) return sessionRequired(request);
  const limited = await limitUserWrites(request, "sealed-openings", user.id, 120, 60_000);
  if (limited) return limited;
  const parsed = await readJsonBody(request, openSealedSchema);
  if (!parsed.ok) return parsed.response;
  try {
    return NextResponse.json(await openSealed(user.id, parsed.data));
  } catch (error) {
    return errorResponse(request, "sealed-open", error);
  }
}
