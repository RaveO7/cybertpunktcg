// Passage complet de l'import des decks méta, commun au cron quotidien et au bouton de /admin :
// réseau réel, robot de l'application, résultat noté dans le journal des tâches.

import { APP_USER_AGENT } from "@/lib/app-user-agent";
import { recordJobFailure, recordJobSuccess } from "@/lib/job-status";
import { prisma } from "@/lib/prisma";
import { importLjdMetaDecks, importMetaDecks, META_IMPORT_JOB, mergeImportResults, type MetaImportResult } from "./import";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Lance l'import (cyberpunk-tcg-sim.online puis LJD) et enregistre son issue ; une erreur inattendue est notée puis relancée. */
export async function runMetaImport(): Promise<MetaImportResult> {
  try {
    const deps = { fetch: (...args: Parameters<typeof fetch>) => fetch(...args), userAgent: APP_USER_AGENT, sleep };
    const result = mergeImportResults([await importMetaDecks(prisma, deps), await importLjdMetaDecks(prisma, deps)]);
    console.info(JSON.stringify(result));
    // Decks déjà importés conservés ; le refus du site ou les pages illisibles restent dans le journal.
    if (result.status === "failed") await recordJobFailure(META_IMPORT_JOB, new Error(result.reason));
    else if (result.unreadable.length > 0) await recordJobFailure(META_IMPORT_JOB, new Error(result.unreadable.join(" ; ")));
    else await recordJobSuccess(META_IMPORT_JOB);
    return result;
  } catch (error) {
    await recordJobFailure(META_IMPORT_JOB, error);
    throw error;
  }
}
