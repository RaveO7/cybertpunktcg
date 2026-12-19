// Taux BCE enregistrés, au format partagé avec le client (un jour coté = USD et GBP pour 1 €).
import { prisma } from "@/lib/prisma";
import { utcDay, utcDayKey } from "@/lib/price-history";
import { RATES_START_DAY } from "@/lib/price-import/exchange-rates";
import type { ExchangeRateDTO } from "./convert";

/** Un taux par jour coté qui a les deux devises, trié par jour, depuis le début de l'historique. */
export async function loadExchangeRates(): Promise<ExchangeRateDTO[]> {
  const rows = await prisma.exchangeRate.findMany({
    where: { day: { gte: utcDay(RATES_START_DAY) } },
    select: { currency: true, day: true, rate: true },
    orderBy: { day: "asc" },
  });
  const byDay = new Map<string, { usd?: number; gbp?: number }>();
  for (const row of rows) {
    const day = utcDayKey(row.day);
    const entry = byDay.get(day) ?? {};
    if (row.currency === "USD") entry.usd = Number(row.rate.toString());
    if (row.currency === "GBP") entry.gbp = Number(row.rate.toString());
    byDay.set(day, entry);
  }
  return [...byDay].flatMap(([day, entry]) => (entry.usd && entry.gbp ? [{ day, usd: entry.usd, gbp: entry.gbp }] : []));
}
