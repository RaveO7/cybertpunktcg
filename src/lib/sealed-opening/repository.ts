// Accès base des ouvertures de produits scellés. Chaque requête porte le `userId` du compte connecté.
import type { Prisma } from "@prisma/client";
import { lineDate } from "../collection-line";
import { prisma } from "../prisma";
import type { SealedOpeningDTO } from "../types";

export const openingSelect = {
  id: true,
  printingId: true,
  conditionId: true,
  unitCost: true,
  costCurrency: true,
  purchasedAt: true,
  notes: true,
  openedAt: true,
  condition: { select: { code: true } },
  cards: {
    select: { printingId: true, conditionId: true, quantity: true, condition: { select: { code: true } } },
    orderBy: { id: "asc" },
  },
} satisfies Prisma.SealedOpeningSelect;

export type OpeningRow = Prisma.SealedOpeningGetPayload<{ select: typeof openingSelect }>;

export function toOpeningDTO(row: OpeningRow): SealedOpeningDTO {
  return {
    id: row.id,
    printingId: row.printingId,
    conditionCode: row.condition.code,
    unitCost: row.unitCost ? row.unitCost.toString() : null,
    costCurrency: row.costCurrency,
    purchasedAt: lineDate(row.purchasedAt),
    openedAt: lineDate(row.openedAt) ?? "",
    cards: row.cards.map((card) => ({
      printingId: card.printingId,
      conditionCode: card.condition.code,
      quantity: card.quantity,
    })),
  };
}

export function findOpening(tx: Prisma.TransactionClient, userId: string, id: string) {
  return tx.sealedOpening.findFirst({ where: { id, userId }, select: openingSelect });
}

/** Nouvelle date et, si fourni, nouveau relevé des cartes. Renvoie false si l'ouverture n'est pas au compte. */
export async function rewriteOpening(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
  data: { openedAt: Date; cards: { printingId: string; conditionId: string; quantity: number }[] | null },
) {
  const updated = await tx.sealedOpening.updateMany({ where: { id, userId }, data: { openedAt: data.openedAt } });
  if (updated.count !== 1) return false;
  if (data.cards) {
    await tx.sealedOpeningCard.deleteMany({ where: { openingId: id, opening: { userId } } });
    await tx.sealedOpeningCard.createMany({ data: data.cards.map((card) => ({ ...card, openingId: id })) });
  }
  return true;
}

export async function deleteOpening(tx: Prisma.TransactionClient, userId: string, id: string) {
  const deleted = await tx.sealedOpening.deleteMany({ where: { id, userId } });
  return deleted.count === 1;
}

/** Journal : ouvertures les plus récentes d'abord. */
export async function listOpenings(userId: string) {
  const rows = await prisma.sealedOpening.findMany({
    where: { userId },
    select: openingSelect,
    orderBy: [{ openedAt: "desc" }, { createdAt: "desc" }],
  });
  return rows.map(toOpeningDTO);
}

/**
 * Retire un exemplaire d'une ligne : la quantité baisse, ou la ligne disparaît si c'était le dernier.
 * Chaque écriture est conditionnée par la quantité lue en base : deux retraits simultanés du dernier
 * exemplaire ne peuvent pas réussir tous les deux. Renvoie « kept », « deleted » ou null (plus rien à retirer).
 */
export async function takeOneCopy(tx: Prisma.TransactionClient, userId: string, lineId: string) {
  const decremented = await tx.collectionItem.updateMany({
    where: { id: lineId, userId, quantity: { gt: 1 } },
    data: { quantity: { decrement: 1 } },
  });
  if (decremented.count === 1) return "kept" as const;
  const deleted = await tx.collectionItem.deleteMany({ where: { id: lineId, userId, quantity: 1 } });
  return deleted.count === 1 ? ("deleted" as const) : null;
}
