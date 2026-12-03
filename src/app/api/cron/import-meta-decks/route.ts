import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { APP_USER_AGENT } from "@/lib/app-user-agent";
import { hasBearerSecret } from "@/lib/bearer-secret";
import { recordJobFailure, recordJobSuccess } from "@/lib/job-status";
import { importMetaDecks, META_IMPORT_JOB } from "@/lib/meta-decks/import";
import { prisma } from "@/lib/prisma";

// Decks méta (cf. specs/decks/meta), appelé chaque jour par Vercel Cron (vercel.json)
// avec « Authorization: Bearer $CRON_SECRET ».
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function GET(request: Request) {
  if (!hasBearerSecret(request, process.env.CRON_SECRET)) return apiError(request, "common.unauthorized", 401);
  try {
    const result = await importMetaDecks(prisma, { fetch: (...args) => fetch(...args), userAgent: APP_USER_AGENT, sleep });
    console.info(JSON.stringify(result));
    if (result.status === "failed") {
      // Decks déjà importés conservés ; le refus du site reste dans le journal des tâches.
      await recordJobFailure(META_IMPORT_JOB, new Error(result.reason));
      return NextResponse.json({ status: "error", message: "Import failed" }, { status: 502 });
    }
    if (result.unreadable.length > 0) await recordJobFailure(META_IMPORT_JOB, new Error(result.unreadable.join(" ; ")));
    else await recordJobSuccess(META_IMPORT_JOB);
    return NextResponse.json(result);
  } catch (error) {
    await recordJobFailure(META_IMPORT_JOB, error);
    return NextResponse.json({ status: "error", message: "Import failed" }, { status: 500 });
  }
}
