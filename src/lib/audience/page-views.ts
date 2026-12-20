import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { utcDay, type Device } from "./classify";

// 13 mois : assez pour comparer un mois à celui de l'année précédente, sous le plafond de 25 mois de la CNIL.
const RETENTION_DAYS = 395;

export type PageViewInput = {
  path: string;
  locale: string;
  referrer: string | null;
  device: Device;
  country: string | null;
  signedIn: boolean;
  ip: string;
  userAgent: string;
};

// Sel du jour gardé par l'instance : une lecture en base par jour et par instance, pas par page vue.
let cachedSalt: { day: string; value: string } | null = null;

/** Sel aléatoire du jour, partagé entre instances : la première qui le tire l'écrit, les autres le relisent. */
async function dailySalt(day: string) {
  if (cachedSalt?.day === day) return cachedSalt.value;
  const upsert = () =>
    prisma.statsSalt.upsert({
      where: { day },
      create: { day, value: randomBytes(32).toString("hex") },
      update: {},
      select: { value: true },
    });
  // Deux instances qui tirent le sel au même instant : la seconde échoue sur la clé unique (P2002) ; le sel
  // est alors écrit, un second essai le relit.
  const salt = await upsert().catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return upsert();
    throw error;
  });
  cachedSalt = { day, value: salt.value };
  return salt.value;
}

/** Empreinte du visiteur pour un jour : la même toute la journée, impossible à relier au lendemain. */
export function visitorHash(salt: string, ip: string, userAgent: string) {
  return createHash("sha256").update(`${salt}|${ip}|${userAgent}`).digest("hex").slice(0, 16);
}

export async function recordPageView({ ip, userAgent, ...view }: PageViewInput, now = new Date()) {
  const day = utcDay(now);
  const salt = await dailySalt(day);
  await prisma.pageView.create({ data: { ...view, day, createdAt: now, visitorHash: visitorHash(salt, ip, userAgent) } });
}

/**
 * Supprime les pages vues, événements d'usage et clics de plus de 13 mois, et les sels des jours passés
 * (appelé par le cron quotidien).
 */
export async function purgeAudience(now = new Date()) {
  const old = { createdAt: { lt: new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000) } };
  const [views, events, clicks, salts] = await prisma.$transaction([
    prisma.pageView.deleteMany({ where: old }),
    prisma.usageEvent.deleteMany({ where: old }),
    prisma.clickSample.deleteMany({ where: old }),
    prisma.statsSalt.deleteMany({ where: { day: { lt: utcDay(now) } } }),
  ]);
  return { views: views.count, events: events.count, clicks: clicks.count, salts: salts.count };
}
