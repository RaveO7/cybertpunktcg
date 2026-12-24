import { tmpdir } from "node:os";
import path from "node:path";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { purgeAudience } from "@/lib/audience/page-views";
import { hashClearPasswords } from "@/lib/auth";
import { purgeOldCardCorrections } from "@/lib/card-corrections";
import { CATALOG_CACHE_TAG } from "@/lib/catalog";
import { purgeOldClientErrors } from "@/lib/client-errors";
import { purgeGeocodeCache } from "@/lib/geo/server";
import { checkPriceGuideFreshness, recordJobFailure, recordJobSuccess } from "@/lib/job-status";
import { reportError } from "@/lib/monitoring";
import { importPrices } from "@/lib/price-import/import-prices";
import { importSecondarySources } from "@/lib/price-import/secondary-sources";
import { prisma } from "@/lib/prisma";
import { purgeExpiredPasswordResets } from "@/lib/password-reset";
import { purgeExpiredRateLimits } from "@/lib/rate-limit";
import { apiError } from "@/lib/api-response";
import { hasBearerSecret } from "@/lib/bearer-secret";

// Appelé chaque jour par Vercel Cron (vercel.json). Vercel envoie « Authorization: Bearer $CRON_SECRET ».
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const JOB_NAME = "import-prices";

export async function GET(request: Request) {
  if (!hasBearerSecret(request, process.env.CRON_SECRET)) return apiError(request, "common.unauthorized", 401);

  // Ménage annexe : un échec ici ne doit pas empêcher l'import.
  await purgeExpiredRateLimits().catch((error) => reportError("purge rate-limit", error));
  await purgeExpiredPasswordResets().catch((error) => reportError("purge password-reset", error));
  await hashClearPasswords().catch((error) => reportError("hachage des mots de passe", error));
  await purgeGeocodeCache().catch((error) => reportError("purge geocode-cache", error));
  await purgeOldClientErrors().catch((error) => reportError("purge client-errors", error));
  await purgeOldCardCorrections().catch((error) => reportError("purge card-corrections", error));
  await purgeAudience().catch((error) => reportError("purge audience", error));

  // Taux BCE et TCGplayer : indépendants de Cardmarket (une panne de l'un ne fige pas les autres) ;
  // chaque échec est signalé par importSecondarySources, qui ne lève jamais.
  const secondary = await importSecondarySources(prisma);
  try {
    // Seul /tmp est inscriptible sur Vercel.
    const result = await importPrices(prisma, { cacheDir: path.join(tmpdir(), "cardmarket") });
    if (result.status === "imported" || secondary.changed) revalidateTag(CATALOG_CACHE_TAG, "max");
    console.info(JSON.stringify({ ...result, secondary }));
    await recordJobSuccess(JOB_NAME);
    await checkPriceGuideFreshness();
    return NextResponse.json(result);
  } catch (error) {
    if (secondary.changed) revalidateTag(CATALOG_CACHE_TAG, "max");
    // Le détail reste dans le journal des tâches ; la réponse HTTP n'expose rien.
    await recordJobFailure(JOB_NAME, error);
    return NextResponse.json({ status: "error", message: "Import failed" }, { status: 500 });
  }
}
