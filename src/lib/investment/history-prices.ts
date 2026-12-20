// Relevés de prix des courbes d'investissement dans la monnaie d'affichage : Cardmarket et TCGplayer
// lus en base, puis ramenés à la monnaie par `snapshotRowsIn` (source de la monnaie d'abord).
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { isCurrency, type CurrencyCode } from "../parse";
import { utcDay, utcDayKey, type SnapshotRow } from "../price-history";
import { TCGPLAYER_KIND, TCGPLAYER_SOURCE } from "../price-import/tcgplayer";
import { convert, type ExchangeRateDTO } from "../pricing/convert";
import { snapshotRowsIn } from "../pricing/history";
import { loadExchangeRates } from "../pricing/rates";

/** Monnaie d'affichage de la courbe et taux pour y convertir prix et achats. */
export type PortfolioMoney = { currency: CurrencyCode; rates: ExchangeRateDTO[] };

export async function loadPortfolioMoney(currency: CurrencyCode): Promise<PortfolioMoney> {
  return { currency, rates: await loadExchangeRates() };
}

/** Une source de prix : filtres de ses relevés et de ses prix courants, monnaie de ses montants. */
export type PriceSourceFilter = {
  snapshot: Prisma.PriceSnapshotWhereInput;
  price: Prisma.PriceWhereInput;
  currency: CurrencyCode;
};

export const CARDMARKET_PRICES: PriceSourceFilter = {
  snapshot: { kind: "trend", source: { code: "cardmarket" } },
  price: { kind: "trend", source: { code: "cardmarket" } },
  currency: "EUR",
};

export const TCGPLAYER_PRICES: PriceSourceFilter = {
  snapshot: { kind: TCGPLAYER_KIND, source: { code: TCGPLAYER_SOURCE } },
  price: { kind: TCGPLAYER_KIND, source: { code: TCGPLAYER_SOURCE } },
  currency: "USD",
};

/** Source de la monnaie d'abord (TCGplayer pour le $, Cardmarket sinon), puis l'autre. */
export function sourcesFor(currency: CurrencyCode): [PriceSourceFilter, PriceSourceFilter] {
  return currency === "USD" ? [TCGPLAYER_PRICES, CARDMARKET_PRICES] : [CARDMARKET_PRICES, TCGPLAYER_PRICES];
}

async function sourceRows(source: PriceSourceFilter, printingIds: string[], afterDay: string | null): Promise<SnapshotRow[]> {
  const snapshots = await prisma.priceSnapshot.findMany({
    where: { ...source.snapshot, printingId: { in: printingIds }, ...(afterDay ? { day: { gt: utcDay(afterDay) } } : {}) },
    select: { printingId: true, amount: true, day: true },
    orderBy: { day: "asc" },
  });
  return snapshots.map((row) => ({ printingId: row.printingId, day: utcDayKey(row.day), amount: Number(row.amount.toString()) }));
}

/** Relevés (après `afterDay`, ou tous) des impressions, dans la monnaie de la courbe. */
export async function loadSnapshotRowsIn(printingIds: string[], afterDay: string | null, money: PortfolioMoney) {
  const [cardmarket, tcgplayer] = await Promise.all([
    sourceRows(CARDMARKET_PRICES, printingIds, afterDay),
    sourceRows(TCGPLAYER_PRICES, printingIds, afterDay),
  ]);
  return snapshotRowsIn(money.currency, cardmarket, tcgplayer, money.rates);
}

/** Prix précédents des impressions, datés de `day` (veille d'un historique d'un seul jour), dans la monnaie. */
export async function loadPreviousRowsIn(printingIds: string[], day: string, money: PortfolioMoney) {
  const previous = (source: PriceSourceFilter) =>
    prisma.price
      .findMany({
        where: { ...source.price, printingId: { in: printingIds }, previousAmount: { not: null } },
        select: { printingId: true, previousAmount: true },
      })
      .then((rows) =>
        rows.flatMap((row) => {
          const amount = Number(row.previousAmount?.toString());
          return Number.isFinite(amount) && amount > 0 ? [{ printingId: row.printingId, day, amount }] : [];
        }),
      );
  const [cardmarket, tcgplayer] = await Promise.all([previous(CARDMARKET_PRICES), previous(TCGPLAYER_PRICES)]);
  return snapshotRowsIn(money.currency, cardmarket, tcgplayer, money.rates);
}

/** Prix d'achat dans la monnaie de la courbe, au taux de `day` ; null sans prix, devise inconnue ou taux. */
export function costIn(amount: number | null, currency: string | null, day: string, money: PortfolioMoney) {
  if (amount == null || !Number.isFinite(amount)) return null;
  const from = currency || "EUR";
  return isCurrency(from) ? convert(amount, from, money.currency, money.rates, day) : null;
}
