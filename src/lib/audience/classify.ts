import { pathnames } from "@/i18n/routing";

// Classement d'une page vue du suivi d'audience maison (cf. specs/site/audience-tracking) : fonctions pures,
// sans accès à la base.

export type Device = "mobile" | "tablet" | "desktop";

// Robots déclarés et navigateurs pilotés (tests, mesures de performance, aperçus de liens).
const BOT_PATTERN = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|bingpreview|curl|wget|python|node-fetch/i;

export function isBot(userAgent: string | null) {
  return !userAgent || BOT_PATTERN.test(userAgent);
}

export function deviceOf(userAgent: string): Device {
  if (/ipad|tablet|kindle|silk|playbook/i.test(userAgent) || (/android/i.test(userAgent) && !/mobile/i.test(userAgent))) {
    return "tablet";
  }
  return /mobi|iphone|ipod|android/i.test(userAgent) ? "mobile" : "desktop";
}

/** Les pages d'administration ne sont pas comptées (visites de l'administrateur, sans intérêt d'audience). */
export function isExcludedPath(path: string) {
  return path === "/admin" || path.startsWith("/admin/");
}

const ROUTES = Object.keys(pathnames).map((route) => (route === "/" ? [] : route.slice(1).split("/")));
const isParam = (segment: string) => segment.startsWith("[") && segment.endsWith("]");

/**
 * Chemin ramené à sa route connue (cf. `pathnames`), sans paramètres ni ancre : les valeurs `[slug]` (pages
 * publiques : carte, boutique, extension…) sont gardées ; les autres (jeton de partage, d'invitation,
 * identifiant) sont remplacées par leur nom (« /classeur/[token] »), pour ne jamais garder un secret.
 * null si le chemin ne correspond à aucune page du site. À segments égaux, la route la plus précise gagne.
 */
export function routePath(path: string) {
  const segments = path.replace(/[?#].*$/, "").split("/").filter(Boolean);
  let best: string[] | null = null;
  let bestStatic = -1;
  for (const route of ROUTES) {
    if (route.length !== segments.length) continue;
    if (!route.every((part, index) => isParam(part) || part === segments[index])) continue;
    const staticCount = route.filter((part) => !isParam(part)).length;
    if (staticCount > bestStatic) {
      best = route;
      bestStatic = staticCount;
    }
  }
  if (!best) return null;
  return `/${best.map((part, index) => (isParam(part) && part !== "[slug]" ? part : (segments[index] ?? part))).join("/")}`;
}

/**
 * Domaine de la source (« https://www.google.com/search?q=x » → « google.com »), null si absente, illisible
 * ou interne au site (`siteHost`).
 */
export function referrerDomain(referrer: string | undefined, siteHost: string) {
  if (!referrer) return null;
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    // Source illisible : traitée comme absente, la page vue reste utile.
    return null;
  }
  const domain = host.replace(/^www\./, "");
  if (!domain || domain === siteHost.toLowerCase().replace(/^www\./, "").replace(/:\d+$/, "")) return null;
  return domain;
}

/** Jour UTC au format AAAA-MM-JJ. */
export function utcDay(date: Date) {
  return date.toISOString().slice(0, 10);
}
