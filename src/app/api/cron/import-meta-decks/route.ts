import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { hasBearerSecret } from "@/lib/bearer-secret";
import { runMetaImport } from "@/lib/meta-decks/run";

// Decks méta (cf. specs/decks/meta), appelé chaque jour par Vercel Cron (vercel.json)
// avec « Authorization: Bearer $CRON_SECRET ».
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!hasBearerSecret(request, process.env.CRON_SECRET)) return apiError(request, "common.unauthorized", 401);
  try {
    const result = await runMetaImport();
    if (result.status === "failed") return NextResponse.json({ status: "error", message: "Import failed" }, { status: 502 });
    return NextResponse.json(result);
  } catch {
    // Erreur déjà notée et signalée par runMetaImport.
    return NextResponse.json({ status: "error", message: "Import failed" }, { status: 500 });
  }
}
