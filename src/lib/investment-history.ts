import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma";
import {
  buildPortfolioHistory,
  buildPrintingHistory,
  extendPortfolioHistory,
  type OwnedQuantity,
  type PortfolioHistoryOptions,
  type SnapshotRow,
  shiftUtcDay,
  type PortfolioHistoryPoint,
  utcDay,
  utcDayKey,
} from "./price-history";
import { CARDS_GROUP_FILTER, SEALED_GROUP_FILTER, SEALED_SET_PREFIX } from "./reference-data";
import { loadOpeningHoldings } from "./sealed-opening/history";
import type { CurrencyCode } from "./parse";
import {
  costIn,
  loadPortfolioMoney,
  loadPreviousRowsIn,
  loadSnapshotRowsIn,
  type PortfolioMoney,
} from "./investment/history-prices";

function setCodeWhere(setCode: string) {
  if (setCode === CARDS_GROUP_FILTER) return { NOT: { code: { startsWith: SEALED_SET_PREFIX } } };
  if (setCode === SEALED_GROUP_FILTER) return { code: { startsWith: SEALED_SET_PREFIX } };
  return { code: setCode };
}

/** Achat daté d'une ligne de la collection, pour le placer sur la courbe. */
export type PortfolioPurchase = {
  day: string;
  printingId: string;
  quantity: number;
  /** Prix d'achat unitaire (dans `currency`), null = inconnu. */
  unitPrice: number | null;
  currency: string | null;
};

/** Ouverture d'un produit scellé, repère de la courbe. */
export type PortfolioOpening = {
  day: string;
  /** Tirage du produit ouvert. */
  printingId: string;
  /** Prix d'achat unitaire (dans `currency`), null = inconnu. */
  unitCost: number | null;
  currency: string | null;
  cards: { printingId: string; quantity: number }[];
};

type PortfolioHistory = { points: PortfolioHistoryPoint[]; days: number };
type PortfolioHistoryResult = PortfolioHistory & { purchases: PortfolioPurchase[]; openings: PortfolioOpening[] };

export async function loadPortfolioPriceHistory(input: {
  userId: string;
  setCode?: string;
  language?: string;
  /** Exemplaires de la collection retenus dans le détail (sélection, recherche, performance). */
  itemIds?: string[];
  /** Monnaie de la courbe : prix et achats y sont convertis au taux de leur jour. */
  currency: CurrencyCode;
}): Promise<PortfolioHistoryResult> {
  const printing: Prisma.PrintingWhereInput | undefined =
    input.setCode || input.language
      ? {
          ...(input.setCode ? { set: setCodeWhere(input.setCode) } : {}),
          ...(input.language ? { language: input.language } : {}),
        }
      : undefined;
  const [items, money] = await Promise.all([
    prisma.collectionItem.findMany({
      where: {
        userId: input.userId,
        quantity: { gt: 0 },
        ...(input.itemIds?.length ? { id: { in: input.itemIds } } : {}),
        ...(printing ? { printing } : {}),
      },
      select: { printingId: true, quantity: true, purchasePrice: true, purchaseCurrency: true, purchasedAt: true, addedAt: true },
      orderBy: { addedAt: "asc" },
    }),
    loadPortfolioMoney(input.currency),
  ]);
  const ownedList: OwnedQuantity[] = items.map((item) => {
    const price = item.purchasePrice == null ? null : Number(item.purchasePrice.toString());
    const fromDay = item.purchasedAt ? utcDayKey(item.purchasedAt) : null;
    return {
      printingId: item.printingId,
      quantity: item.quantity,
      fromDay,
      // Achat converti au taux du jour d'achat (ou d'ajout si la date d'achat est inconnue).
      cost: costIn(price, item.purchaseCurrency, fromDay ?? utcDayKey(item.addedAt), money),
    };
  });
  const purchases: PortfolioPurchase[] = items
    .filter((item) => item.purchasedAt != null)
    .map((item) => {
      const price = item.purchasePrice == null ? null : Number(item.purchasePrice.toString());
      const unitPrice = price != null && Number.isFinite(price) ? price : null;
      return {
        day: utcDayKey(item.purchasedAt as Date),
        printingId: item.printingId,
        quantity: item.quantity,
        unitPrice,
        currency: unitPrice == null ? null : item.purchaseCurrency || "EUR",
      };
    });

  // Ensemble d'exemplaires : calcul complet, pas de ligne de cache par ensemble. Cartes précises : tout
  // leur historique de prix, y compris avant l'achat (l'investi et le P&L partent de l'achat).
  // Les produits déjà ouverts n'en font pas partie (ils ne sont plus des exemplaires de la collection).
  if (input.itemIds?.length) {
    const printingIds = [...new Set(items.map((item) => item.printingId))];
    if (printingIds.length === 0) return { points: [], days: 0, purchases: [], openings: [] };
    const rows = await loadSnapshotRowsIn(printingIds, null, money);
    return {
      ...(await computeFullHistory(printingIds, ownedList, rows, money, { valueBeforePurchase: true })),
      purchases: sortByDay(purchases),
      openings: [],
    };
  }

  const opened = await loadOpeningHoldings(input.userId, printing, money);
  const owned = [...ownedList, ...opened.owned];
  const extras = { purchases: sortByDay([...purchases, ...opened.purchases]), openings: opened.openings };
  const printingIds = [...new Set(owned.map((row) => row.printingId))];
  if (printingIds.length === 0) return { points: [], days: 0, ...extras };

  // Une ligne de cache par monnaie ; celle en € garde la clé d'avant l'ajout des monnaies.
  const scope = `${input.setCode ?? "*"}|${input.language ?? "*"}${input.currency === "EUR" ? "" : `|${input.currency}`}`;
  try {
    return { ...(await loadWithCache(input.userId, scope, printingIds, owned, money)), ...extras };
  } catch (error) {
    // Le cache n'est qu'une optimisation (ex. table absente en production) : la courbe reste disponible.
    console.warn("[investment-history] cache indisponible, calcul complet :", error);
    const rows = await loadSnapshotRowsIn(printingIds, null, money);
    return { ...(await computeFullHistory(printingIds, owned, rows, money)), ...extras };
  }
}

function sortByDay<T extends { day: string }>(rows: T[]) {
  return rows.sort((left, right) => left.day.localeCompare(right.day));
}

const cachedPointsSchema = z.array(
  z.object({
    day: z.string(),
    marketTotal: z.number(),
    pricedCopies: z.number(),
    invested: z.number().optional(),
    profit: z.number().nullable().optional(),
  }),
);

const cachedPricesSchema = z.record(z.string(), z.number());

async function loadWithCache(
  userId: string,
  scope: string,
  printingIds: string[],
  ownedList: OwnedQuantity[],
  money: PortfolioMoney,
): Promise<PortfolioHistory> {
  const fingerprint = collectionFingerprint(ownedList);
  const cache = await prisma.portfolioHistoryCache.findUnique({
    where: { userId_scope: { userId, scope } },
  });
  const usable = cache?.fingerprint === fingerprint ? cache : null;
  // Un cache illisible lève : l'appelant retombe sur le calcul complet.
  const cachedPoints: PortfolioHistoryPoint[] = usable ? cachedPointsSchema.parse(JSON.parse(usable.pointsJson)) : [];
  const cachedPrices = new Map<string, number>(
    usable ? Object.entries(cachedPricesSchema.parse(JSON.parse(usable.lastPricesJson))) : [],
  );
  const cachedLastDay = usable?.lastDay ?? null;

  // Sans cache valide : tout l'historique. Sinon : seulement les jours après le dernier figé.
  const rows = await loadSnapshotRowsIn(printingIds, cachedLastDay, money);

  const dayKeys = new Set(rows.map((row) => row.day));
  if (cachedPoints.length + dayKeys.size <= 1) {
    // Pas encore d'historique : calcul complet (léger), non mis en cache.
    return computeFullHistory(
      printingIds,
      ownedList,
      cachedLastDay ? await loadSnapshotRowsIn(printingIds, null, money) : rows,
      money,
    );
  }

  // Les deux derniers jours peuvent encore être réécrits par l'import des prix : on ne fige que <= J-2.
  const settledDay = utcDayKey(shiftUtcDay(utcDay(), -SETTLE_DELAY_DAYS));
  const settledRows = rows.filter((row) => row.day <= settledDay);
  const recentRows = rows.filter((row) => row.day > settledDay);

  const settled = extendPortfolioHistory(ownedList, cachedPrices, settledRows);
  const settledPoints = [...cachedPoints, ...settled.points];
  const settledLastDay = settledRows.reduce<string | null>(
    (max, row) => (max == null || row.day > max ? row.day : max),
    cachedLastDay,
  );

  if (!usable || settledRows.length > 0) {
    const data = {
      fingerprint,
      lastDay: settledLastDay,
      lastPricesJson: JSON.stringify(Object.fromEntries(settled.lastPrice)),
      pointsJson: JSON.stringify(settledPoints),
    };
    await prisma.portfolioHistoryCache.upsert({
      where: { userId_scope: { userId, scope } },
      create: { userId, scope, ...data },
      update: data,
    });
  }

  const recent = extendPortfolioHistory(ownedList, settled.lastPrice, recentRows);
  const points = [...settledPoints, ...recent.points];
  return { points, days: points.length };
}

/** Courbe complète sans cache. Avec un seul jour d'historique, on ajoute la veille à partir du prix précédent. */
async function computeFullHistory(
  printingIds: string[],
  ownedList: OwnedQuantity[],
  allRows: SnapshotRow[],
  money: PortfolioMoney,
  options: PortfolioHistoryOptions = {},
) {
  if (new Set(allRows.map((row) => row.day)).size <= 1) {
    const priorDay = utcDayKey(shiftUtcDay(utcDay(), -1));
    allRows.push(...(await loadPreviousRowsIn(printingIds, priorDay, money)));
  }
  const points = buildPortfolioHistory(ownedList, allRows, options);
  return { points, days: points.length };
}

/** Changer cette valeur invalide tous les caches (ex. si le calcul de la courbe évolue). */
const CACHE_VERSION = "3";
const SETTLE_DELAY_DAYS = 2;

/** Empreinte des exemplaires (quantité, dates de détention et prix d'achat) : toute modification invalide le cache. */
function collectionFingerprint(owned: OwnedQuantity[]) {
  const entries = owned
    .map((row) => `${row.printingId}:${row.quantity}:${row.fromDay ?? ""}:${row.untilDay ?? ""}:${row.cost ?? ""}`)
    .sort();
  const hash = createHash("sha256").update(CACHE_VERSION);
  for (const entry of entries) hash.update(`|${entry}`);
  return hash.digest("hex");
}

/** À appeler quand l'historique passé des prix est modifié (suppression de snapshots…). */
export async function clearPortfolioHistoryCache() {
  await prisma.portfolioHistoryCache.deleteMany({});
}

/** Historique Cardmarket (€) d'une impression : fiches publiques. */
export async function loadPrintingPriceHistory(printingId: string) {
  const snapshots = await prisma.priceSnapshot.findMany({
    where: { printingId, kind: "trend", source: { code: "cardmarket" } },
    select: { amount: true, day: true },
    orderBy: { day: "asc" },
  });
  return buildPrintingHistory(
    snapshots.map((row) => ({ printingId, day: utcDayKey(row.day), amount: Number(row.amount.toString()) })),
  );
}

/** Historique d'une impression dans la monnaie d'affichage (fiche de l'application). */
export async function loadPrintingPriceHistoryIn(printingId: string, currency: CurrencyCode) {
  const money = await loadPortfolioMoney(currency);
  return buildPrintingHistory(await loadSnapshotRowsIn([printingId], null, money));
}
