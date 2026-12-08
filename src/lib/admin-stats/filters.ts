// Filtres du bloc Audience de /admin/statistiques : une valeur exacte par dimension, gardés dans l'adresse
// de la page et transmis tels quels à l'API (mêmes noms de paramètres).

export const AUDIENCE_FILTER_KEYS = ["path", "referrer", "country", "locale", "device"] as const;
export type AudienceFilterKey = (typeof AUDIENCE_FILTER_KEYS)[number];
export type AudienceFilters = Partial<Record<AudienceFilterKey, string>>;

/** Filtres lus dans des paramètres d'adresse ; les valeurs vides sont ignorées. */
export function filtersFromParams(params: URLSearchParams): AudienceFilters {
  const filters: AudienceFilters = {};
  for (const key of AUDIENCE_FILTER_KEYS) {
    const value = params.get(key);
    if (value) filters[key] = value;
  }
  return filters;
}

/** Écrit les filtres dans des paramètres d'adresse (les autres paramètres sont gardés). */
export function writeFilters(params: URLSearchParams, filters: AudienceFilters) {
  for (const key of AUDIENCE_FILTER_KEYS) {
    const value = filters[key];
    if (value) params.set(key, value);
    else params.delete(key);
  }
  return params;
}
