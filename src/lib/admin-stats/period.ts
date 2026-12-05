// Période des statistiques d'administration (cf. specs/admin/statistics) : fonctions pures.
import { utcDay } from "../audience/classify";

export const PERIOD_DAYS = [7, 30, 90] as const;
export type PeriodDays = (typeof PERIOD_DAYS)[number];

const DAY_MS = 24 * 60 * 60 * 1000;

export type Period = {
  days: PeriodDays;
  /** Début inclus, fin exclue (maintenant). */
  start: Date;
  end: Date;
  /** Période précédente de même durée, pour la comparaison. */
  previousStart: Date;
};

export function periodEnding(days: PeriodDays, now: Date): Period {
  const start = new Date(now.getTime() - days * DAY_MS);
  return { days, start, end: now, previousStart: new Date(start.getTime() - days * DAY_MS) };
}

/** Jours UTC (AAAA-MM-JJ) couverts par la période, du plus ancien au plus récent. */
export function periodDays(period: Period) {
  const days: string[] = [];
  for (let time = period.start.getTime(); utcDay(new Date(time)) <= utcDay(period.end); time += DAY_MS) {
    const day = utcDay(new Date(time));
    if (days.at(-1) !== day) days.push(day);
  }
  return days;
}

/** Chiffre de la période et celui de la précédente, pour afficher la variation. */
export type Trend = { current: number; previous: number };

/** Variation en pour cent arrondie, null sans base de comparaison (période précédente à zéro). */
export function variation({ current, previous }: Trend) {
  return previous === 0 ? null : Math.round(((current - previous) / previous) * 100);
}
