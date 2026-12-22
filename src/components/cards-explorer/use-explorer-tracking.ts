"use client";

import { useLocale } from "next-intl";
import { useEffect } from "react";
import { normalizeSearchTerm, SEARCH_TERM_MIN } from "@/lib/audience/usage-event-names";
import { chosenFilterValues } from "@/lib/cards/filter-usage";
import { defaultFilters } from "@/lib/cards/filters";
import { trackUsage } from "@/lib/client/usage-events";
import type { Filters } from "@/lib/types";

const SETTLE_MS = 1500;

// Recherches et filtres déjà envoyés : une fois par page ouverte, pas à chaque retour sur la même valeur.
const sent = new Set<string>();

function once(key: string, send: () => void) {
  if (sent.has(key)) return;
  sent.add(key);
  send();
}

/**
 * Recherches et filtres du catalogue (cf. specs/site/usage-events) : mesurés une fois stables pendant 1,5 s,
 * pour ne compter ni chaque lettre tapée ni chaque case cochée puis décochée.
 */
export function useExplorerTracking(
  filters: Filters,
  prefs: Pick<Filters, "sort" | "collection">,
  resultCount: number,
  ready: boolean,
) {
  const locale = useLocale();

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      const term = normalizeSearchTerm(filters.q);
      if (term.length >= SEARCH_TERM_MIN) once(`search:${term}`, () => trackUsage("search", term, locale, resultCount));
      for (const value of chosenFilterValues(filters, defaultFilters(true, prefs))) {
        once(`filter:${value}`, () => trackUsage("filter", value, locale));
      }
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [filters, prefs, resultCount, ready, locale]);
}
