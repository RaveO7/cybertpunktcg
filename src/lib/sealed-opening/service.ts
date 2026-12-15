// Ouverture d'un produit scellé : un exemplaire quitte la collection, l'ouverture garde ses informations
// d'achat et le relevé des cartes obtenues, versées au besoin dans la collection (datées du jour d'ouverture).
import type { Prisma } from "@prisma/client";
import { fail } from "../app-error";
import type { OpenSealedInput, UpdateOpeningInput } from "../api-schemas/sealed-openings";
import { purchaseDay } from "../collection-line";
import { depositCollectionLines, readCollectionLine, type LineDeposit } from "../collection-mutate";
import { prisma } from "../prisma";
import { isOpenableCardType, isSealedSetCode } from "../reference-data";
import type { SealedOpeningMutation } from "../api-responses";
import {
  deleteOpening,
  findOpening,
  listOpenings,
  openingSelect,
  rewriteOpening,
  takeOneCopy,
  toOpeningDTO,
} from "./repository";

export { listOpenings };

type ContentLine = { printingId: string; conditionCode: string; quantity: number };
type ResolvedLine = ContentLine & { conditionId: string };

/** Contenu vérifié (cartes actives, pas de scellé, états connus), doublons fusionnés. */
async function resolveContents(contents: ContentLine[]): Promise<ResolvedLine[]> {
  if (contents.length === 0) return [];
  const [printings, conditions] = await Promise.all([
    prisma.printing.findMany({
      where: { id: { in: [...new Set(contents.map((line) => line.printingId))] }, isActive: true },
      select: { id: true, set: { select: { code: true } } },
    }),
    prisma.condition.findMany({ select: { id: true, code: true } }),
  ]);
  const setCodeByPrinting = new Map(printings.map((printing) => [printing.id, printing.set.code]));
  const conditionIds = new Map(conditions.map((condition) => [condition.code, condition.id]));
  const merged = new Map<string, ResolvedLine>();
  for (const line of contents) {
    const setCode = setCodeByPrinting.get(line.printingId);
    if (setCode === undefined) fail("sealedOpenings.cardNotFound");
    if (isSealedSetCode(setCode)) fail("sealedOpenings.sealedInContents");
    const conditionId = conditionIds.get(line.conditionCode);
    if (!conditionId) fail("collection.conditionNotFound");
    const key = `${line.printingId}|${conditionId}`;
    const current = merged.get(key);
    merged.set(key, { ...line, conditionId, quantity: (current?.quantity ?? 0) + line.quantity });
  }
  return [...merged.values()];
}

/** Jour d'ouverture en jour UTC à minuit ; aujourd'hui par défaut. */
function openingDay(openedAt: string | undefined) {
  return purchaseDay(openedAt ?? new Date().toISOString()) as Date;
}

function checkAfterPurchase(openedAt: Date, purchasedAt: Date | null) {
  if (purchasedAt && openedAt < purchasedAt) fail("sealedOpenings.beforePurchase");
}

/** Cartes obtenues versées dans la collection : sans prix ni notes, achetées le jour de l'ouverture. */
function pulledDeposits(lines: ResolvedLine[], openedAt: Date): LineDeposit[] {
  return lines.map((line) => ({
    printingId: line.printingId,
    conditionId: line.conditionId,
    conditionCode: line.conditionCode,
    quantity: line.quantity,
    notes: null,
    purchasePrice: null,
    purchaseCurrency: null,
    purchasedAt: openedAt,
  }));
}

function cardRows(lines: ResolvedLine[]): Prisma.SealedOpeningCardCreateWithoutOpeningInput[] {
  return lines.map((line) => ({
    quantity: line.quantity,
    printing: { connect: { id: line.printingId } },
    condition: { connect: { id: line.conditionId } },
  }));
}

export async function openSealed(userId: string, input: OpenSealedInput): Promise<SealedOpeningMutation> {
  const contents = await resolveContents(input.contents);
  const openedAt = openingDay(input.openedAt);
  return prisma.$transaction(async (tx) => {
    const line = await tx.collectionItem.findFirst({
      where: { id: input.collectionItemId, userId },
      select: {
        id: true,
        printingId: true,
        conditionId: true,
        purchasePrice: true,
        purchaseCurrency: true,
        purchasedAt: true,
        notes: true,
        printing: { select: { card: { select: { cardType: true } } } },
      },
    });
    if (!line) fail("sealedOpenings.notInCollection", 404);
    if (!isOpenableCardType(line.printing.card.cardType)) fail("sealedOpenings.notSealed");
    checkAfterPurchase(openedAt, line.purchasedAt);

    const taken = await takeOneCopy(tx, userId, line.id);
    if (!taken) fail("sealedOpenings.notInCollection", 409);
    const opening = await tx.sealedOpening.create({
      data: {
        user: { connect: { id: userId } },
        printing: { connect: { id: line.printingId } },
        condition: { connect: { id: line.conditionId } },
        unitCost: line.purchasePrice,
        costCurrency: line.purchasePrice == null ? null : line.purchaseCurrency || "EUR",
        purchasedAt: line.purchasedAt,
        notes: line.notes,
        openedAt,
        cards: { create: cardRows(contents) },
      },
      select: openingSelect,
    });
    const pulled = input.addToCollection ? await depositCollectionLines(tx, userId, pulledDeposits(contents, openedAt)) : [];
    const remaining = taken === "kept" ? await readCollectionLine(tx, userId, line.id) : null;
    return {
      opening: toOpeningDTO(opening),
      items: remaining ? [remaining, ...pulled] : pulled,
      deletedIds: taken === "deleted" ? [line.id] : [],
    };
  });
}

/**
 * Date et/ou contenu corrigés. Avec `addToCollection`, seuls les exemplaires ajoutés par rapport au
 * relevé précédent vont dans la collection : rien n'est retiré de la collection (elle a pu changer depuis).
 */
export async function updateOpening(userId: string, id: string, input: UpdateOpeningInput): Promise<SealedOpeningMutation> {
  const contents = input.contents ? await resolveContents(input.contents) : null;
  return prisma.$transaction(async (tx) => {
    const current = await findOpening(tx, userId, id);
    if (!current) fail("sealedOpenings.notFound", 404);
    const openedAt = input.openedAt ? openingDay(input.openedAt) : current.openedAt;
    checkAfterPurchase(openedAt, current.purchasedAt);

    const before = new Map(current.cards.map((card) => [`${card.printingId}|${card.conditionId}`, card.quantity]));
    const added = (contents ?? [])
      .map((line) => ({ ...line, quantity: line.quantity - (before.get(`${line.printingId}|${line.conditionId}`) ?? 0) }))
      .filter((line) => line.quantity > 0);
    const cards = contents?.map(({ printingId, conditionId, quantity }) => ({ printingId, conditionId, quantity })) ?? null;
    if (!(await rewriteOpening(tx, userId, current.id, { openedAt, cards }))) fail("sealedOpenings.notFound", 404);
    const opening = await findOpening(tx, userId, current.id);
    if (!opening) fail("sealedOpenings.notFound", 404);
    const pulled = input.addToCollection ? await depositCollectionLines(tx, userId, pulledDeposits(added, openedAt)) : [];
    return { opening: toOpeningDTO(opening), items: pulled, deletedIds: [] };
  });
}

/** Annulation : le produit revient dans la collection tel qu'il était ; les cartes obtenues n'y sont pas touchées. */
export async function cancelOpening(userId: string, id: string): Promise<SealedOpeningMutation> {
  return prisma.$transaction(async (tx) => {
    const current = await findOpening(tx, userId, id);
    if (!current) fail("sealedOpenings.notFound", 404);
    if (!(await deleteOpening(tx, userId, current.id))) fail("sealedOpenings.notFound", 404);
    const items = await depositCollectionLines(tx, userId, [
      {
        printingId: current.printingId,
        conditionId: current.conditionId,
        conditionCode: current.condition.code,
        quantity: 1,
        notes: current.notes,
        purchasePrice: current.unitCost,
        purchaseCurrency: current.costCurrency,
        purchasedAt: current.purchasedAt,
      },
    ]);
    return { opening: null, items, deletedIds: [] };
  });
}
