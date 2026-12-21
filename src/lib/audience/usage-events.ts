import { reportError } from "../monitoring";
import { prisma } from "../prisma";
import { deviceOf, isBot, utcDay, type Device } from "./classify";
import type { UsageEventName } from "./usage-event-names";
import { trackingDisabled } from "./visitor";

export type UsageEventInput = {
  name: UsageEventName;
  value: string;
  count?: number;
  locale: string | null;
  device: Device;
  signedIn: boolean;
};

export async function recordUsageEvent(event: UsageEventInput, now = new Date()) {
  await prisma.usageEvent.create({ data: { ...event, day: utcDay(now), createdAt: now } });
}

/**
 * Événement d'une action d'un membre, enregistré par la route après sa réussite (plus fiable qu'un envoi du
 * navigateur, que les bloqueurs de publicité peuvent couper). Mêmes exclusions que les mesures envoyées par le
 * navigateur ; un échec est signalé sans faire échouer l'action du membre.
 */
export async function recordMemberUsage(
  request: Request,
  user: { role: string },
  event: { name: UsageEventName; value: string; count?: number },
) {
  const userAgent = request.headers.get("user-agent");
  if (trackingDisabled() || isBot(userAgent) || user.role === "admin") return;
  await recordUsageEvent({ ...event, locale: null, device: deviceOf(userAgent ?? ""), signedIn: true }).catch(
    (error: unknown) => reportError("usage-event", error, { name: event.name }),
  );
}
