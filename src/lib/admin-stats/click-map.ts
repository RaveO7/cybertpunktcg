import { prisma } from "../prisma";
import type { Ranked } from "./count";
import { periodEnding, type PeriodDays } from "./period";

const TOP_PAGES = 20;
// Assez pour une carte de chaleur lisible, sans envoyer toute la table au navigateur.
const MAX_POINTS = 5000;

type ClickMapDevice = "mobile" | "desktop";

type ClickMapResult = {
  pages: Ranked[];
  path: string | null;
  total: number;
  rage: number;
  dead: number;
  points: { x: number; y: number; rage: boolean; dead: boolean }[];
};

/**
 * Carte des clics d'une page (cf. specs/admin/statistics) : pages les plus cliquées de la période pour le type
 * d'appareil, puis les points de la page demandée (la plus cliquée par défaut), les plus récents d'abord.
 */
export async function clickMap(days: PeriodDays, device: ClickMapDevice, path: string | undefined, now = new Date()): Promise<ClickMapResult> {
  const period = periodEnding(days, now);
  const where = { device, createdAt: { gte: period.start, lt: period.end } };
  const rows = await prisma.clickSample.groupBy({
    by: ["path"],
    where,
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
    take: TOP_PAGES,
  });
  const pages: Ranked[] = rows.map((row) => ({ key: row.path, count: row._count.id }));
  const selected = path ?? pages[0]?.key ?? null;
  if (!selected) return { pages, path: null, total: 0, rage: 0, dead: 0, points: [] };

  const onPage = { ...where, path: selected };
  const [total, rage, dead, points] = await Promise.all([
    prisma.clickSample.count({ where: onPage }),
    prisma.clickSample.count({ where: { ...onPage, rage: true } }),
    prisma.clickSample.count({ where: { ...onPage, dead: true } }),
    prisma.clickSample.findMany({
      where: onPage,
      select: { x: true, y: true, rage: true, dead: true },
      orderBy: { createdAt: "desc" },
      take: MAX_POINTS,
    }),
  ]);
  return { pages, path: selected, total, rage, dead, points };
}
