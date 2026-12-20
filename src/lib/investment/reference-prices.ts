// Prix de début de période des cartes possédées (variation du marché de l'investissement), dans la
// monnaie d'affichage : source de la monnaie d'abord, l'autre source convertie pour les cartes sans relevé.
import { prisma } from "../prisma";
import type { CurrencyCode } from "../parse";
import { shiftUtcDay, utcDayKey } from "../price-history";
import { convert } from "../pricing/convert";
import { loadPortfolioMoney, sourcesFor, type PriceSourceFilter } from "./history-prices";

type Span = { printingId: string; first: Date | null; last: Date | null };
type Reference = { amount: number; day: string };

/** Premier et dernier jour coté de chaque carte pour une source. */
async function spansOf(source: PriceSourceFilter, printingIds: string[]): Promise<Span[]> {
  if (printingIds.length === 0) return [];
  const rows = await prisma.priceSnapshot.groupBy({
    by: ["printingId"],
    where: { ...source.snapshot, amount: { gt: 0 }, printingId: { in: printingIds } },
    _min: { day: true },
    _max: { day: true },
  });
  return rows.map((row) => ({ printingId: row.printingId, first: row._min.day, last: row._max.day }));
}

/** Prix d'un jour précis par carte, en une requête (les cartes d'un même jour sont regroupées). */
async function snapshotAmounts(source: PriceSourceFilter, dayByPrinting: ReadonlyMap<string, Date>) {
  const byDay = new Map<number, string[]>();
  for (const [printingId, day] of dayByPrinting) {
    const group = byDay.get(day.getTime());
    if (group) group.push(printingId);
    else byDay.set(day.getTime(), [printingId]);
  }
  if (byDay.size === 0) return new Map<string, number>();
  const rows = await prisma.priceSnapshot.findMany({
    where: { ...source.snapshot, amount: { gt: 0 }, OR: [...byDay].map(([time, ids]) => ({ day: new Date(time), printingId: { in: ids } })) },
    select: { printingId: true, amount: true },
  });
  return new Map(rows.map((row) => [row.printingId, Number(row.amount.toString())]));
}

/**
 * Prix de référence d'une source, dans sa monnaie : dernier relevé <= `day` (ou le plus ancien si `day`
 * est nul = tout l'historique) ; sans relevé assez ancien, le plus ancien connu, ou le prix précédent
 * quand il n'existe qu'un seul jour d'historique (comme la courbe). Un jour par carte, jamais tout l'historique.
 */
async function referencesFrom(
  source: PriceSourceFilter,
  spans: Span[],
  printingIds: string[],
  day: string | null,
  priorDay: string,
): Promise<Map<string, Reference>> {
  const referenceDay = new Map<string, Date>();
  if (day != null) {
    const before = await prisma.priceSnapshot.groupBy({
      by: ["printingId"],
      where: { ...source.snapshot, amount: { gt: 0 }, printingId: { in: printingIds }, day: { lt: shiftUtcDay(day, 1) } },
      _max: { day: true },
    });
    for (const row of before) if (row._max.day) referenceDay.set(row.printingId, row._max.day);
  }
  const spanById = new Map(spans.map((span) => [span.printingId, span]));
  const earliestDay = new Map<string, Date>();
  const singleDay: string[] = [];
  for (const printingId of printingIds) {
    if (referenceDay.has(printingId)) continue;
    const first = spanById.get(printingId)?.first;
    const last = spanById.get(printingId)?.last;
    if (first) earliestDay.set(printingId, first);
    if (!first || first.getTime() === last?.getTime()) singleDay.push(printingId);
  }

  const [amounts, previous] = await Promise.all([
    snapshotAmounts(source, new Map([...referenceDay, ...earliestDay])),
    singleDay.length > 0
      ? prisma.price.findMany({
          where: { ...source.price, printingId: { in: singleDay }, previousAmount: { not: null } },
          select: { printingId: true, previousAmount: true },
        })
      : [],
  ]);
  const reference = new Map<string, Reference>();
  for (const [printingId, at] of referenceDay) {
    const amount = amounts.get(printingId);
    if (amount != null) reference.set(printingId, { amount, day: utcDayKey(at) });
  }
  for (const price of previous) {
    const amount = Number(price.previousAmount?.toString());
    if (Number.isFinite(amount) && amount > 0) reference.set(price.printingId, { amount, day: priorDay });
  }
  for (const [printingId, at] of earliestDay) {
    const amount = amounts.get(printingId);
    if (amount != null && !reference.has(printingId)) reference.set(printingId, { amount, day: utcDayKey(at) });
  }
  return reference;
}

/**
 * Prix de référence de chaque carte possédée au début d'une période de `days` jours, comptée depuis le
 * dernier jour d'historique (comme la courbe ; aujourd'hui sans historique), dans `currency`.
 */
export async function loadReferencePrices(input: {
  userId: string;
  days: number | null;
  currency: CurrencyCode;
}): Promise<{ day: string | null; prices: Record<string, number> }> {
  const [items, money] = await Promise.all([
    prisma.collectionItem.findMany({ where: { userId: input.userId, quantity: { gt: 0 } }, select: { printingId: true } }),
    loadPortfolioMoney(input.currency),
  ]);
  const printingIds = [...new Set(items.map((item) => item.printingId))];
  const [native, fallback] = sourcesFor(input.currency);
  const [nativeSpans, fallbackSpans] = await Promise.all([spansOf(native, printingIds), spansOf(fallback, printingIds)]);
  const lastDay = [...nativeSpans, ...fallbackSpans].reduce<string | null>((max, span) => {
    const key = span.last ? utcDayKey(span.last) : null;
    return key != null && (max == null || key > max) ? key : max;
  }, null);
  const day = input.days == null ? null : utcDayKey(shiftUtcDay(lastDay ?? utcDayKey(), -input.days));
  if (printingIds.length === 0) return { day, prices: {} };

  const priorDay = utcDayKey(shiftUtcDay(lastDay ?? utcDayKey(), -1));
  const nativeReference = await referencesFrom(native, nativeSpans, printingIds, day, priorDay);
  const missing = printingIds.filter((printingId) => !nativeReference.has(printingId));
  const fallbackReference =
    missing.length > 0 ? await referencesFrom(fallback, fallbackSpans, missing, day, priorDay) : new Map<string, Reference>();

  const prices: Record<string, number> = {};
  for (const [references, source] of [[nativeReference, native], [fallbackReference, fallback]] as const) {
    for (const [printingId, reference] of references) {
      const amount = convert(reference.amount, source.currency, input.currency, money.rates, reference.day);
      if (amount != null) prices[printingId] = amount;
    }
  }
  return { day, prices };
}
