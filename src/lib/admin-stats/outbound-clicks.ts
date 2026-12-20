import { prisma } from "../prisma";
import type { DateRange, Ranked } from "./count";
import { periodDays, type Period } from "./period";

const TOP_CARDS = 10;

/** Visiteurs distincts par jour (une empreinte par jour, comme l'audience). */
async function visitorsByDay(createdAt: DateRange) {
  const rows = await prisma.outboundClick.groupBy({ by: ["day", "visitorHash"], where: { createdAt } });
  const byDay = new Map<string, number>();
  for (const row of rows) byDay.set(row.day, (byDay.get(row.day) ?? 0) + 1);
  return byDay;
}

const sum = (values: Iterable<number>) => [...values].reduce((total, value) => total + value, 0);

/**
 * Clics d'achat CardNexus de la période (cf. specs/admin/statistics, bloc Clics CardNexus) : les filtres d'audience
 * ne s'y appliquent pas. Les cartes sont nommées depuis le catalogue (nom et sous-titre) ; une carte qui n'y est plus garde son slug.
 */
export async function outboundClickStats(period: Period) {
  const createdAt = { gte: period.start, lt: period.end };
  const previousRange = { gte: period.previousStart, lt: period.start };
  const orderByCount = { _count: { id: "desc" } } as const;
  const [clicks, previousClicks, visitors, previousVisitors, clicksByDay, placements, cards] = await Promise.all([
    prisma.outboundClick.count({ where: { createdAt } }),
    prisma.outboundClick.count({ where: { createdAt: previousRange } }),
    visitorsByDay(createdAt),
    visitorsByDay(previousRange),
    prisma.outboundClick.groupBy({ by: ["day"], where: { createdAt }, _count: { id: true } }),
    prisma.outboundClick.groupBy({ by: ["placement"], where: { createdAt }, _count: { id: true }, orderBy: orderByCount }),
    prisma.outboundClick.groupBy({
      by: ["card"],
      where: { createdAt, card: { not: null } },
      _count: { id: true },
      orderBy: orderByCount,
      take: TOP_CARDS,
    }),
  ]);
  const slugs = cards.flatMap((row) => (row.card ? [row.card] : []));
  const names = new Map(
    (await prisma.card.findMany({ where: { slug: { in: slugs } }, select: { slug: true, displayName: true } })).map((card) => [card.slug, card.displayName]),
  );
  const clicksOf = new Map(clicksByDay.map((row) => [row.day, row._count.id]));

  return {
    clicks: { current: clicks, previous: previousClicks },
    visitors: { current: sum(visitors.values()), previous: sum(previousVisitors.values()) },
    daily: periodDays(period).map((day) => ({ day, clicks: clicksOf.get(day) ?? 0, visitors: visitors.get(day) ?? 0 })),
    placements: placements.map((row): Ranked => ({ key: row.placement, count: row._count.id })),
    cards: slugs.map((slug, index) => ({ slug, name: names.get(slug) ?? slug, count: cards[index]._count.id })),
  };
}
