import { prisma } from "../prisma";
import { countTrend } from "./count";
import type { Period } from "./period";

/** Activité des comptes sur la période. Collection : sans date d'ajout, ajouts et modifications confondus. */
export async function activityStats(period: Period) {
  const [collectionLines, decks, wishlist, sales, sellAlerts, collectionShares, deckShares, pushSubscriptions] = await Promise.all([
    countTrend(period, (range) => prisma.collectionItem.count({ where: { updatedAt: range } })),
    countTrend(period, (range) => prisma.deck.count({ where: { createdAt: range } })),
    countTrend(period, (range) => prisma.wishlistItem.count({ where: { createdAt: range } })),
    countTrend(period, (range) => prisma.collectionSale.count({ where: { createdAt: range } })),
    countTrend(period, (range) => prisma.sellAlert.count({ where: { createdAt: range } })),
    countTrend(period, (range) => prisma.collectionShare.count({ where: { createdAt: range } })),
    countTrend(period, (range) => prisma.deckShare.count({ where: { createdAt: range } })),
    countTrend(period, (range) => prisma.pushSubscription.count({ where: { createdAt: range } })),
  ]);
  return {
    collectionLines,
    decks,
    wishlist,
    sales,
    sellAlerts,
    shares: { current: collectionShares.current + deckShares.current, previous: collectionShares.previous + deckShares.previous },
    pushSubscriptions,
  };
}
