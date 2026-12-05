import { SESSION_MAX_AGE_SECONDS } from "../auth";
import { prisma } from "../prisma";
import { countTrend } from "./count";
import type { Period } from "./period";

/**
 * Comptes. « Actifs » : session ouverte ou prolongée pendant la période. Une session est prolongée au plus une
 * fois par jour à `maintenant + 400 jours` : sa dernière ouverture vaut `expiresAt − 400 jours`, à un jour près.
 * Seule la dernière ouverture est connue : pas de comparaison avec la période précédente pour ce chiffre.
 */
export async function accountStats(period: Period) {
  const activeSince = new Date(period.start.getTime() + SESSION_MAX_AGE_SECONDS * 1000);
  const [total, created, active, publicAccounts, withPassword, providers] = await Promise.all([
    prisma.user.count(),
    countTrend(period, (range) => prisma.user.count({ where: { createdAt: range } })),
    prisma.session.groupBy({ by: ["userId"], where: { expiresAt: { gte: activeSince } } }),
    prisma.user.count({ where: { isPublic: true } }),
    prisma.user.count({ where: { passwordHash: { not: null } } }),
    prisma.oAuthAccount.groupBy({ by: ["provider"], _count: { id: true }, orderBy: { provider: "asc" } }),
  ]);
  return {
    total,
    created,
    active: active.length,
    public: publicAccounts,
    logins: [{ key: "password", count: withPassword }, ...providers.map((row) => ({ key: row.provider, count: row._count.id }))],
  };
}
