import { readSessionToken, userFromSessionToken } from "../auth";
import { deviceOf, isBot } from "./classify";

// Règles communes aux mesures maison (pages vues, événements d'usage, clics) : cf. specs/site/audience-tracking.

/** Interrupteur : serveur des tests e2e (navigateurs émulés, comptés sinon comme des visiteurs), ou arrêt en prod. */
export function trackingDisabled() {
  return process.env.AUDIENCE_TRACKING === "off";
}

/**
 * Visiteur dont la mesure compte, ou null : robot déclaré, ou administrateur (ses visites sont des contrôles du
 * site, pas de l'audience ; une lecture de session, seulement si connecté).
 */
export async function measuredVisitor(request: Request) {
  const userAgent = request.headers.get("user-agent");
  if (isBot(userAgent)) return null;
  const token = readSessionToken(request);
  if (token && (await userFromSessionToken(token))?.role === "admin") return null;
  return { userAgent: userAgent ?? "", device: deviceOf(userAgent ?? ""), signedIn: token !== null };
}
