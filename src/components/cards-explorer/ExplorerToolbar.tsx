"use client";

import { useTranslations } from "next-intl";
import { SortControl } from "@/components/cards-explorer/SortControl";
import type { Filters } from "@/lib/types";

/** Barre du haut de l'explorateur : filtres, recherche, tri et bouton du mode ajout (absent sans lui). */
export function ExplorerToolbar({
  query,
  sort,
  filtersDrawerOpen,
  filtersCollapsed,
  addMode,
  onOpenFilters,
  onChange,
}: {
  query: string;
  sort: Filters["sort"];
  filtersDrawerOpen: boolean;
  filtersCollapsed: boolean;
  /** État du bouton du mode ajout ; null : pas de bouton (lecture seule, ouverture d'un produit). */
  addMode: { active: boolean; onToggle: () => void } | null;
  onOpenFilters: () => void;
  onChange: (partial: Partial<Filters>) => void;
}) {
  const t = useTranslations();
  return (
    <div className="mb-4 flex flex-wrap gap-2 sm:flex-nowrap sm:gap-3">
      <button
        type="button"
        aria-label={t("cards.filters")}
        aria-expanded={filtersDrawerOpen}
        className={`grid h-10 w-10 shrink-0 place-items-center border border-line text-cyan sm:border-0 ${
          filtersCollapsed ? "" : "lg:hidden"
        }`}
        onClick={onOpenFilters}
      >
        <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75">
          <path d="M3 5h14M3 10h14M3 15h14" strokeLinecap="square" />
        </svg>
      </button>
      <input
        value={query}
        onChange={(event) => onChange({ q: event.target.value, page: 1 })}
        placeholder={t("cards.searchPlaceholder")}
        aria-label={t("common.search")}
        type="search"
        enterKeyHint="search"
        className="h-10 min-w-0 flex-1 basis-[calc(100%-3rem)] border border-line-field bg-panel px-3 text-sm outline-none focus:border-cyan sm:basis-40"
      />
      <SortControl sort={sort} onChange={(next) => onChange({ sort: next, page: 1 })} />
      {addMode ? (
        <button
          type="button"
          aria-pressed={addMode.active}
          className={`h-10 shrink-0 px-3 text-sm ${addMode.active ? "bg-yellow font-semibold text-black" : "border border-yellow text-yellow"}`}
          onClick={addMode.onToggle}
        >
          {t("cards.addMode")}
        </button>
      ) : null}
    </div>
  );
}
