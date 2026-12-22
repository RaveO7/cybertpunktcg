import { USAGE_VALUE_MAX } from "@/lib/audience/usage-event-names";
import { whenIdle } from "./when-idle";

/**
 * Événement d'usage anonyme (recherche, filtre, import de deck, cf. specs/site/usage-events), envoyé au repos du
 * navigateur par `sendBeacon` (sans cookie, sans attendre de réponse). Hors ligne, `sendBeacon` échoue sans
 * bruit : l'événement est perdu.
 */
export function trackUsage(name: "search" | "filter" | "import", value: string, locale: string, count?: number) {
  whenIdle(() => {
    navigator.sendBeacon("/api/stats/event", JSON.stringify({ name, value: value.slice(0, USAGE_VALUE_MAX), count, locale }));
  });
}
