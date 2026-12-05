import { prisma } from "../prisma";
import { countTrend } from "./count";
import type { Period } from "./period";
import { speedInsightsUrl } from "./vercel";

const TOP_ERRORS = 5;

export async function healthStats(period: Period) {
  const [clientErrors, topErrors, jobs] = await Promise.all([
    countTrend(period, (range) => prisma.clientError.count({ where: { createdAt: range } })),
    prisma.clientError.groupBy({
      by: ["message"],
      where: { createdAt: { gte: period.start, lt: period.end } },
      _count: { id: true },
      orderBy: { _count: { id: "desc" } },
      take: TOP_ERRORS,
    }),
    prisma.jobStatus.findMany({
      select: { name: true, lastRunAt: true, lastSuccessAt: true, consecutiveFailures: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return {
    speedInsightsUrl: speedInsightsUrl(),
    clientErrors,
    topErrors: topErrors.map((row) => ({ key: row.message.slice(0, 200), count: row._count.id })),
    jobs: jobs.map((job) => ({
      name: job.name,
      lastRunAt: job.lastRunAt.toISOString(),
      lastSuccessAt: job.lastSuccessAt?.toISOString() ?? null,
      consecutiveFailures: job.consecutiveFailures,
    })),
  };
}
