// Taux de référence de la BCE (USD et GBP pour 1 €), un par jour ouvré, depuis l'API de données de la BCE.
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { utcDay, utcDayKey } from "../price-history";

const ECB_URL = "https://data-api.ecb.europa.eu/service/data/EXR/D.USD+GBP.EUR.SP00.A";
/** Début de l'historique : le jeu est sorti en 2026, aucun achat plus ancien à convertir. */
export const RATES_START_DAY = "2026-01-01";

const rateRowSchema = z.object({
  currency: z.enum(["USD", "GBP"]),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rate: z.coerce.number().positive(),
});
export type EcbRate = z.infer<typeof rateRowSchema>;

/** Lignes utiles du CSV « csvdata » de la BCE (colonnes CURRENCY, TIME_PERIOD, OBS_VALUE). */
export function parseEcbCsv(text: string): EcbRate[] {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const columns = header.split(",");
  const currencyAt = columns.indexOf("CURRENCY");
  const dayAt = columns.indexOf("TIME_PERIOD");
  const valueAt = columns.indexOf("OBS_VALUE");
  if (currencyAt < 0 || dayAt < 0 || valueAt < 0) throw new Error("CSV BCE : colonnes attendues absentes");
  // Les colonnes utiles précèdent les seuls champs entre guillemets (titres) : un découpage simple suffit.
  return lines
    .map((line) => line.split(","))
    .filter((cells) => cells[valueAt] !== "")
    .map((cells) => rateRowSchema.parse({ currency: cells[currencyAt], day: cells[dayAt], rate: cells[valueAt] }));
}

export async function saveExchangeRates(prisma: PrismaClient, rates: EcbRate[]) {
  await prisma.$transaction(
    rates.map((row) =>
      prisma.exchangeRate.upsert({
        where: { currency_day: { currency: row.currency, day: utcDay(row.day) } },
        update: { rate: row.rate },
        create: { currency: row.currency, day: utcDay(row.day), rate: row.rate },
      }),
    ),
  );
  return rates.length;
}

/** Importe les taux depuis le dernier jour connu (inclus, pour reprendre une correction), sinon depuis 2026. */
export async function importExchangeRates(prisma: PrismaClient) {
  const last = await prisma.exchangeRate.findFirst({ orderBy: { day: "desc" }, select: { day: true } });
  const start = last ? utcDayKey(last.day) : RATES_START_DAY;
  const response = await fetch(`${ECB_URL}?startPeriod=${start}&format=csvdata`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`BCE : HTTP ${response.status}`);
  return saveExchangeRates(prisma, parseEcbCsv(await response.text()));
}
