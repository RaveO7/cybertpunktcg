import { prisma } from "../prisma";
import { countTrend } from "./count";
import type { Period } from "./period";

export async function tournamentStats(period: Period) {
  const [created, players, byStatus, shops, upcomingOfficial] = await Promise.all([
    countTrend(period, (range) => prisma.tournament.count({ where: { createdAt: range } })),
    countTrend(period, (range) => prisma.tournamentPlayer.count({ where: { createdAt: range } })),
    prisma.tournament.groupBy({ by: ["status"], _count: { id: true }, orderBy: { status: "asc" } }),
    prisma.shop.groupBy({ by: ["status"], _count: { id: true }, orderBy: { status: "asc" } }),
    prisma.officialEvent.count({ where: { startsAt: { gte: period.end } } }),
  ]);
  return {
    created,
    players,
    byStatus: byStatus.map((row) => ({ key: row.status, count: row._count.id })),
    shops: shops.map((row) => ({ key: row.status, count: row._count.id })),
    upcomingOfficial,
  };
}
