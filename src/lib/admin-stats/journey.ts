import { SESSION_MAX_AGE_SECONDS } from "../auth";
import { prisma } from "../prisma";
import type { Period } from "./period";

const DAY_MS = 24 * 60 * 60 * 1000;
const RETURN_AFTER_DAYS: number[] = [7, 30];

/**
 * Bloc Parcours (cf. specs/admin/statistics), calculé depuis les comptes créés pendant la période (administrateurs
 * exclus) : première carte, premier deck, retour après 7 et 30 jours. Dernière activité connue : dernière
 * ouverture d'une session, qui vaut `expiresAt − durée d'une session` (même règle que le bloc Comptes). Le retour
 * après N jours ne compte que les comptes créés depuis au moins N jours.
 */
export async function journeyStats(period: Period, now = new Date()) {
  const users = await prisma.user.findMany({
    where: { role: { not: "admin" }, createdAt: { gte: period.start, lt: period.end } },
    select: {
      createdAt: true,
      _count: { select: { items: { where: { quantity: { gt: 0 } } }, decks: true } },
      sessions: { select: { expiresAt: true }, orderBy: { expiresAt: "desc" }, take: 1 },
    },
  });
  const lastActivity = (user: (typeof users)[number]) =>
    user.sessions[0] ? user.sessions[0].expiresAt.getTime() - SESSION_MAX_AGE_SECONDS * 1000 : user.createdAt.getTime();
  const returned = RETURN_AFTER_DAYS.map((days) => {
    const eligible = users.filter((user) => user.createdAt.getTime() <= now.getTime() - days * DAY_MS);
    return {
      days,
      eligible: eligible.length,
      returned: eligible.filter((user) => lastActivity(user) >= user.createdAt.getTime() + days * DAY_MS).length,
    };
  });
  return {
    signups: users.length,
    withCard: users.filter((user) => user._count.items > 0).length,
    withDeck: users.filter((user) => user._count.decks > 0).length,
    returned,
  };
}
