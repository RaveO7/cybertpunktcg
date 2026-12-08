import { prisma } from "../prisma";
import type { DateRange, Ranked } from "./count";
import type { AudienceFilters } from "./filters";
import { periodDays, type Period } from "./period";

const TOP = 10;

type ViewWhere = AudienceFilters & { createdAt: DateRange };

/** Visiteurs distincts : une empreinte par jour, donc un même visiteur sur deux jours compte deux fois. */
async function visitorsByDay(where: ViewWhere) {
  const rows = await prisma.pageView.groupBy({ by: ["day", "visitorHash"], where });
  const byDay = new Map<string, number>();
  for (const row of rows) byDay.set(row.day, (byDay.get(row.day) ?? 0) + 1);
  return byDay;
}

const sum = (values: Iterable<number>) => [...values].reduce((total, value) => total + value, 0);

/** Audience de la période ; les filtres (valeur exacte par dimension) s'appliquent à tous les chiffres du bloc. */
export async function audienceStats(period: Period, filters: AudienceFilters = {}) {
  const where: ViewWhere = { ...filters, createdAt: { gte: period.start, lt: period.end } };
  const previous: ViewWhere = { ...filters, createdAt: { gte: period.previousStart, lt: period.start } };
  const orderByCount = { _count: { id: "desc" } } as const;
  const [views, previousViews, visitors, previousVisitors, viewsByDay, paths, referrers, devices, countries, locales] =
    await Promise.all([
      prisma.pageView.count({ where }),
      prisma.pageView.count({ where: previous }),
      visitorsByDay(where),
      visitorsByDay(previous),
      prisma.pageView.groupBy({ by: ["day"], where, _count: { id: true } }),
      prisma.pageView.groupBy({ by: ["path"], where, _count: { id: true }, orderBy: orderByCount, take: TOP }),
      prisma.pageView.groupBy({
        by: ["referrer"],
        where: { ...where, referrer: filters.referrer ?? { not: null } },
        _count: { id: true },
        orderBy: orderByCount,
        take: TOP,
      }),
      prisma.pageView.groupBy({ by: ["device"], where, _count: { id: true }, orderBy: orderByCount }),
      prisma.pageView.groupBy({
        by: ["country"],
        where: { ...where, country: filters.country ?? { not: null } },
        _count: { id: true },
        orderBy: orderByCount,
        take: TOP,
      }),
      prisma.pageView.groupBy({ by: ["locale"], where, _count: { id: true }, orderBy: orderByCount }),
    ]);

  const viewsOf = new Map(viewsByDay.map((row) => [row.day, row._count.id]));
  const rank = <T extends { _count: { id: number } }>(rows: T[], key: (row: T) => string | null): Ranked[] =>
    rows.map((row) => ({ key: key(row) ?? "", count: row._count.id }));

  return {
    views: { current: views, previous: previousViews },
    visitors: { current: sum(visitors.values()), previous: sum(previousVisitors.values()) },
    daily: periodDays(period).map((day) => ({ day, views: viewsOf.get(day) ?? 0, visitors: visitors.get(day) ?? 0 })),
    paths: rank(paths, (row) => row.path),
    referrers: rank(referrers, (row) => row.referrer),
    devices: rank(devices, (row) => row.device),
    countries: rank(countries, (row) => row.country),
    locales: rank(locales, (row) => row.locale),
  };
}
