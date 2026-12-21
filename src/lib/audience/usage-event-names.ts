// Événements d'usage (cf. specs/site/usage-events) : liste fermée et normalisation, sans dépendance serveur
// (importé aussi par le navigateur).

export const USAGE_EVENTS = ["search", "filter", "collection-add", "wishlist-add", "import"] as const;
export type UsageEventName = (typeof USAGE_EVENTS)[number];

export const USAGE_VALUE_MAX = 100;
const SEARCH_TERM_MAX = 60;
export const SEARCH_TERM_MIN = 2;

/** Terme de recherche comparable d'une saisie à l'autre : minuscules, espaces réduits, 60 caractères au plus. */
export function normalizeSearchTerm(query: string) {
  return query.trim().toLowerCase().replace(/\s+/g, " ").slice(0, SEARCH_TERM_MAX).trim();
}
