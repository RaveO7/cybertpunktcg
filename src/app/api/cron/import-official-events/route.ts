import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { APP_USER_AGENT } from "@/lib/app-user-agent";
import { hasBearerSecret } from "@/lib/bearer-secret";
import { recordJobFailure, recordJobSuccess } from "@/lib/job-status";
import { importOfficialEvents, OFFICIAL_IMPORT_JOB } from "@/lib/official-events/import";
import { prisma } from "@/lib/prisma";

// Tournois officiels (cf. specs/tournaments/official-import), appelé chaque nuit par Vercel Cron
// (vercel.json) avec « Authorization: Bearer $CRON_SECRET ».
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!hasBearerSecret(request, process.env.CRON_SECRET)) return apiError(request, "common.unauthorized", 401);
  try {
    const result = await importOfficialEvents(prisma, { fetch: (...args) => fetch(...args), userAgent: APP_USER_AGENT });
    console.info(JSON.stringify(result));
    if (result.status === "failed") {
      // Données de la veille conservées ; le détail reste dans le journal des tâches.
      await recordJobFailure(OFFICIAL_IMPORT_JOB, new Error(result.reason));
      return NextResponse.json({ status: "error", message: "Import failed" }, { status: 502 });
    }
    await recordJobSuccess(OFFICIAL_IMPORT_JOB);
    return NextResponse.json(result);
  } catch (error) {
    await recordJobFailure(OFFICIAL_IMPORT_JOB, error);
    return NextResponse.json({ status: "error", message: "Import failed" }, { status: 500 });
  }
}
