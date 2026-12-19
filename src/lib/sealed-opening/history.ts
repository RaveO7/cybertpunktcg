// Produits ouverts sur la courbe d'investissement : détenus de l'achat à la veille de l'ouverture,
// leur coût reste investi ensuite ; chaque ouverture est un repère de la courbe.
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { shiftUtcDay, utcDayKey, type OwnedQuantity } from "../price-history";
import type { PortfolioOpening, PortfolioPurchase } from "../investment-history";
import { costIn, type PortfolioMoney } from "../investment/history-prices";

function unitAmount(value: { toString(): string } | null) {
  const amount = value == null ? null : Number(value.toString());
  return amount != null && Number.isFinite(amount) ? amount : null;
}

/** Ouvertures du compte dont le produit entre dans le périmètre (`printing` : filtre extension / langue). */
export async function loadOpeningHoldings(
  userId: string,
  printing: Prisma.PrintingWhereInput | undefined,
  /** Monnaie de la courbe : coût converti au taux du jour d'achat (sinon de l'ouverture). */
  money: PortfolioMoney,
) {
  const rows = await prisma.sealedOpening.findMany({
    where: { userId, ...(printing ? { printing } : {}) },
    select: {
      printingId: true,
      unitCost: true,
      costCurrency: true,
      purchasedAt: true,
      openedAt: true,
      cards: { select: { printingId: true, quantity: true } },
    },
    orderBy: { openedAt: "asc" },
  });
  const owned: OwnedQuantity[] = [];
  const purchases: PortfolioPurchase[] = [];
  const openings: PortfolioOpening[] = [];
  for (const row of rows) {
    const unitCost = unitAmount(row.unitCost);
    const currency = unitCost == null ? null : row.costCurrency || "EUR";
    const day = utcDayKey(row.openedAt);
    owned.push({
      printingId: row.printingId,
      quantity: 1,
      fromDay: row.purchasedAt ? utcDayKey(row.purchasedAt) : null,
      untilDay: utcDayKey(shiftUtcDay(row.openedAt, -1)),
      cost: costIn(unitCost, currency, utcDayKey(row.purchasedAt ?? row.openedAt), money),
    });
    if (row.purchasedAt) {
      purchases.push({ day: utcDayKey(row.purchasedAt), printingId: row.printingId, quantity: 1, unitPrice: unitCost, currency });
    }
    openings.push({ day, printingId: row.printingId, unitCost, currency, cards: row.cards });
  }
  return { owned, purchases, openings };
}
