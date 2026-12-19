// Import quotidien des prix de marché TCGplayer (en USD) depuis TCGCSV, à côté de Cardmarket.
import type { PrismaClient } from "@prisma/client";
import type { z } from "zod";
import { languageTwinAssignments } from "../cardmarket/clones";
import { utcDay, utcDayKey } from "../price-history";
import { matchTcgplayerPrices } from "../tcgplayer/match";
import {
  marketPriceByProduct,
  TCGPLAYER_CATEGORY_ID,
  tcgGroupsSchema,
  tcgPricesSchema,
  tcgProductsSchema,
  toTcgProduct,
  type TcgPriceRow,
  type TcgProduct,
} from "../tcgplayer/parse";

const TCGCSV_BASE = `https://tcgcsv.com/tcgplayer/${TCGPLAYER_CATEGORY_ID}`;
export const TCGPLAYER_SOURCE = "tcgplayer";
export const TCGPLAYER_KIND = "market";

async function fetchJson<T extends z.ZodType>(url: string, schema: T): Promise<z.infer<T>> {
  // TCGCSV refuse les agents par défaut (node, undici) et demande « Application/version ».
  const response = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; price-import/1.0)" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`TCGCSV : HTTP ${response.status} (${url})`);
  return schema.parse(await response.json());
}

async function downloadTcgplayer() {
  const groups = await fetchJson(`${TCGCSV_BASE}/groups`, tcgGroupsSchema);
  const products: TcgProduct[] = [];
  const priceRows: TcgPriceRow[] = [];
  for (const group of groups.results) {
    const [groupProducts, groupPrices] = await Promise.all([
      fetchJson(`${TCGCSV_BASE}/${group.groupId}/products`, tcgProductsSchema),
      fetchJson(`${TCGCSV_BASE}/${group.groupId}/prices`, tcgPricesSchema),
    ]);
    products.push(...groupProducts.results.map((row) => toTcgProduct(row, group.name)));
    priceRows.push(...groupPrices.results);
  }
  return { products, prices: marketPriceByProduct(priceRows) };
}

function moneyChanged(left: number, right: number) {
  return Math.round(left * 100) !== Math.round(right * 100);
}

/** Télécharge, associe et enregistre les prix TCGplayer du jour (prix courant, prix précédent, point d'historique). */
export async function importTcgplayerPrices(prisma: PrismaClient) {
  const [{ products, prices }, sets, printings] = await Promise.all([
    downloadTcgplayer(),
    prisma.set.findMany({ select: { code: true, name: true } }),
    prisma.printing.findMany({
      where: { isActive: true },
      select: { id: true, collectorNumber: true, set: { select: { code: true } }, card: { select: { canonicalName: true } } },
    }),
  ]);
  const locals = printings.map((printing) => ({
    id: printing.id,
    setCode: printing.set.code,
    collectorNumber: printing.collectorNumber,
    name: printing.card.canonicalName,
  }));
  const report = matchTcgplayerPrices(products, prices, sets, locals);
  const assignments = [...report.assignments, ...languageTwinAssignments(report.assignments, locals)];
  // Rien d'associé : données inattendues, on garde les derniers prix connus.
  if (assignments.length === 0) throw new Error("TCGplayer : aucun prix associé à une impression");

  const source = await prisma.priceSource.upsert({
    where: { code: TCGPLAYER_SOURCE },
    update: { name: "TCGplayer" },
    create: { code: TCGPLAYER_SOURCE, name: "TCGplayer" },
  });
  const existing = await prisma.price.findMany({
    where: { sourceId: source.id, kind: TCGPLAYER_KIND },
    select: { printingId: true, amount: true, previousAmount: true },
  });
  const priorByPrinting = new Map(existing.map((price) => [price.printingId, price]));
  const rows = assignments.map((assignment) => {
    const next = Number(assignment.amount);
    const prior = priorByPrinting.get(assignment.printingId);
    const oldAmount = prior ? Number(prior.amount.toString()) : null;
    const previousAmount =
      oldAmount != null && moneyChanged(oldAmount, next) ? oldAmount.toFixed(2) : (prior?.previousAmount?.toString() ?? null);
    return {
      printingId: assignment.printingId,
      sourceId: source.id,
      kind: TCGPLAYER_KIND,
      amount: assignment.amount,
      previousAmount,
      currency: "USD",
    };
  });

  await prisma.$transaction(async (tx) => {
    await tx.price.deleteMany({ where: { sourceId: source.id, kind: TCGPLAYER_KIND } });
    for (let index = 0; index < rows.length; index += 200) {
      await tx.price.createMany({ data: rows.slice(index, index + 200) });
    }
  });

  const today = utcDay();
  for (let index = 0; index < assignments.length; index += 200) {
    await prisma.$transaction(
      assignments.slice(index, index + 200).flatMap((assignment) => [
        prisma.priceSnapshot.upsert({
          where: {
            printingId_sourceId_kind_day: { printingId: assignment.printingId, sourceId: source.id, kind: TCGPLAYER_KIND, day: today },
          },
          update: { amount: assignment.amount, currency: "USD" },
          create: { printingId: assignment.printingId, sourceId: source.id, kind: TCGPLAYER_KIND, amount: assignment.amount, currency: "USD", day: today },
        }),
        prisma.printing.update({ where: { id: assignment.printingId }, data: { tcgplayerProductId: assignment.productId } }),
      ]),
    );
  }

  return {
    productsRead: products.length,
    pricedProducts: report.pricedProducts,
    matchedProducts: report.assignments.length,
    printingsPriced: assignments.length,
    unknownGroups: report.unknownGroups,
    unmatchedSamples: report.unmatchedSamples,
    snapshotDay: utcDayKey(today),
  };
}
