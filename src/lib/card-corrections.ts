import type { z } from "zod";
import type { cardCorrectionSchema } from "./api-schemas";
import { prisma } from "./prisma";

// Assez pour entraîner et comparer plusieurs versions de la reconnaissance, sans garder les photos indéfiniment.
const RETENTION_DAYS = 730;

/** Enregistre la bonne réponse d'une carte, sans compte ; false si une impression n'existe pas. */
export async function saveCardCorrection({ id, foundPrintingId, correctPrintingId, crop }: z.infer<typeof cardCorrectionSchema>) {
  const ids = [...new Set([correctPrintingId, ...(foundPrintingId ? [foundPrintingId] : [])])];
  if ((await prisma.printing.count({ where: { id: { in: ids } } })) !== ids.length) return false;
  const data = { foundPrintingId, correctPrintingId, crop: Uint8Array.from(Buffer.from(crop, "base64")) };
  await prisma.cardCorrection.upsert({ where: { id }, create: { id, ...data }, update: data });
  return true;
}

/** Supprime les corrections de plus de deux ans (appelé par le cron quotidien). */
export async function purgeOldCardCorrections(now = new Date()) {
  const { count } = await prisma.cardCorrection.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000) } },
  });
  return count;
}
