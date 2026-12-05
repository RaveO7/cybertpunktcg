import type { Period, Trend } from "./period";

export type DateRange = { gte: Date; lt: Date };

/** Compte la période et la précédente avec la même requête (`count` reçoit l'intervalle de dates). */
export async function countTrend(period: Period, count: (range: DateRange) => Promise<number>): Promise<Trend> {
  const [current, previous] = await Promise.all([
    count({ gte: period.start, lt: period.end }),
    count({ gte: period.previousStart, lt: period.start }),
  ]);
  return { current, previous };
}

export type Ranked = { key: string; count: number };
