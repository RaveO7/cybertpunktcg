import { prisma } from "../prisma";
import type { OutboundPlacement } from "../api-schemas";
import { utcDay, type Device } from "./classify";
import { dailySalt, visitorHash } from "./page-views";

export type OutboundClickInput = {
  placement: OutboundPlacement;
  /** Slug public de la carte ; null pour le deck. */
  card: string | null;
  locale: string;
  device: Device;
  country: string | null;
  ip: string;
  userAgent: string;
};

/** Clic sur un lien d'achat CardNexus (cf. specs/site/outbound-clicks) : même empreinte du jour que les pages vues. */
export async function recordOutboundClick({ ip, userAgent, ...click }: OutboundClickInput, now = new Date()) {
  const day = utcDay(now);
  const salt = await dailySalt(day);
  await prisma.outboundClick.create({ data: { ...click, day, createdAt: now, visitorHash: visitorHash(salt, ip, userAgent) } });
}

/** Carte du catalogue désignée par son slug public (un clic ne doit pas viser une carte inventée). */
export async function catalogHasCard(slug: string) {
  return (await prisma.card.count({ where: { slug } })) > 0;
}
