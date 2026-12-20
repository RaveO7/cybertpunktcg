// Statistiques de la page /admin/statistiques (cf. specs/admin/statistics) : un calcul par bloc, lancés ensemble.
// Seul le bloc Vercel peut échouer sans faire échouer l'ensemble (il rend `{ status: "error" }`).
import { accountStats } from "./accounts";
import { activityStats } from "./activity";
import { audienceStats } from "./audience";
import type { AudienceFilters } from "./filters";
import { healthStats } from "./health";
import { journeyStats } from "./journey";
import { outboundClickStats } from "./outbound-clicks";
import { periodEnding, type PeriodDays } from "./period";
import { tournamentStats } from "./tournaments";
import { usageStats } from "./usage";
import { vercelStats } from "./vercel";

export async function adminStatistics(days: PeriodDays, now = new Date(), filters: AudienceFilters = {}) {
  const period = periodEnding(days, now);
  const [audience, outboundClicks, vercel, accounts, activity, tournaments, health, usage, journey] = await Promise.all([
    audienceStats(period, filters),
    outboundClickStats(period),
    vercelStats(period),
    accountStats(period),
    activityStats(period),
    tournamentStats(period),
    healthStats(period),
    usageStats(period),
    journeyStats(period, now),
  ]);
  return { days, audience, outboundClicks, vercel, accounts, activity, tournaments, health, usage, journey };
}

export type AdminStatistics = Awaited<ReturnType<typeof adminStatistics>>;
