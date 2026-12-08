import { utcDay } from "../audience/classify";
import { SESSION_MAX_AGE_SECONDS } from "../auth";
import { prisma } from "../prisma";
import { countTrend, type DateRange } from "./count";
import { periodDays, type Period } from "./period";

/** Les comptes administrateurs ne sont pas comptés : leurs visites de contrôle fausseraient les chiffres. */
const member = { role: { not: "admin" } };

/** Une ligne par événement de la période, ramenée à son jour UTC. */
function perDay(dates: { createdAt: Date }[]) {
  const byDay = new Map<string, number>();
  for (const { createdAt } of dates) byDay.set(utcDay(createdAt), (byDay.get(utcDay(createdAt)) ?? 0) + 1);
  return byDay;
}

/**
 * Comptes (administrateurs exclus). « Actifs » : session ouverte ou prolongée pendant la période. Une session est
 * prolongée au plus une fois par jour à `maintenant + 400 jours` : sa dernière ouverture vaut `expiresAt − 400
 * jours`, à un jour près. Seule la dernière ouverture est connue : pas de comparaison pour ce chiffre.
 * « Connexions » : sessions ouvertes pendant la période (une par connexion) ; une session fermée par une
 * déconnexion est supprimée, donc n'est plus comptée.
 */
export async function accountStats(period: Period) {
  const activeSince = new Date(period.start.getTime() + SESSION_MAX_AGE_SECONDS * 1000);
  const range: DateRange = { gte: period.start, lt: period.end };
  const [total, created, connections, active, publicAccounts, withPassword, providers, sessionDates, accountDates] =
    await Promise.all([
      prisma.user.count({ where: member }),
      countTrend(period, (range) => prisma.user.count({ where: { ...member, createdAt: range } })),
      countTrend(period, (range) => prisma.session.count({ where: { createdAt: range, user: member } })),
      prisma.session.groupBy({ by: ["userId"], where: { expiresAt: { gte: activeSince }, user: member } }),
      prisma.user.count({ where: { ...member, isPublic: true } }),
      prisma.user.count({ where: { ...member, passwordHash: { not: null } } }),
      prisma.oAuthAccount.groupBy({ by: ["provider"], where: { user: member }, _count: { id: true }, orderBy: { provider: "asc" } }),
      prisma.session.findMany({ where: { createdAt: range, user: member }, select: { createdAt: true } }),
      prisma.user.findMany({ where: { ...member, createdAt: range }, select: { createdAt: true } }),
    ]);
  const connectionsOf = perDay(sessionDates);
  const createdOf = perDay(accountDates);
  return {
    total,
    created,
    connections,
    active: active.length,
    public: publicAccounts,
    logins: [{ key: "password", count: withPassword }, ...providers.map((row) => ({ key: row.provider, count: row._count.id }))],
    daily: periodDays(period).map((day) => ({ day, connections: connectionsOf.get(day) ?? 0, created: createdOf.get(day) ?? 0 })),
  };
}
