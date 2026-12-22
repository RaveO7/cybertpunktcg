import type { Filters } from "../types";

// Filtres mesurés par les événements d'usage (cf. specs/site/usage-events) : ni la recherche (événement à part),
// ni le tri, la page ou la carte ouverte, qui ne filtrent rien.
const LIST_KEYS = ["colors", "types", "tags", "keywords", "costs", "powers", "rams", "artists"] as const;
const SINGLE_KEYS = ["language", "set", "eddiable", "rarity", "collection", "condition"] as const;

/** Valeurs de filtre choisies par le visiteur, « clé:valeur », hors valeurs par défaut de la page. */
export function chosenFilterValues(filters: Filters, defaults: Filters) {
  const values: string[] = [];
  for (const key of LIST_KEYS) {
    for (const value of filters[key]) if (!defaults[key].includes(value)) values.push(`${key}:${value}`);
  }
  for (const key of SINGLE_KEYS) {
    if (filters[key] && filters[key] !== defaults[key]) values.push(`${key}:${filters[key]}`);
  }
  return values;
}
