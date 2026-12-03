import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { requireAdmin } from "@/lib/catalog";
import { jobStatusSummary } from "@/lib/job-status";
import { META_IMPORT_JOB } from "@/lib/meta-decks/import";
import { runMetaImport } from "@/lib/meta-decks/run";

// Import des decks méta à la demande, depuis /admin (cf. specs/decks/meta) : le même passage que le cron,
// réservé aux administrateurs.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Dernier passage de l'import (cron ou bouton). */
export async function GET(request: Request) {
  if (!(await requireAdmin(request))) return apiError(request, "common.adminOnly", 403);
  return NextResponse.json({ job: await jobStatusSummary(META_IMPORT_JOB) });
}

/** Lance l'import maintenant ; le résultat (réussi ou refusé par le site) est rendu tel quel. */
export async function POST(request: Request) {
  if (!(await requireAdmin(request))) return apiError(request, "common.adminOnly", 403);
  try {
    const result = await runMetaImport();
    return NextResponse.json({ result, job: await jobStatusSummary(META_IMPORT_JOB) });
  } catch {
    // Erreur déjà notée et signalée par runMetaImport.
    return apiError(request, "common.serverError", 500);
  }
}
