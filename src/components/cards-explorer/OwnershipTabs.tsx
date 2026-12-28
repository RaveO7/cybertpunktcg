"use client";

import { useTranslations } from "next-intl";
import type { CollectionFilter } from "@/lib/types";

const TABS = [
  { value: "all", label: "common.all" },
  { value: "owned", label: "filters.quickOwned" },
  { value: "missing", label: "filters.quickMissing" },
  { value: "duplicates", label: "filters.quickDuplicates" },
] as const satisfies readonly { value: CollectionFilter; label: string }[];

/** Possession, au-dessus de la grille : le même critère que « Collection » dans le panneau de filtres. */
export function OwnershipTabs({ value, onChange }: { value: CollectionFilter; onChange: (value: CollectionFilter) => void }) {
  const t = useTranslations();
  return (
    <div role="group" aria-label={t("filters.collection")} className="mb-4 flex border border-line sm:max-w-md">
      {TABS.map((tab) => (
        <button
          key={tab.value}
          type="button"
          aria-pressed={value === tab.value}
          onClick={() => onChange(tab.value)}
          className={`min-h-11 flex-1 px-1 text-sm ${value === tab.value ? "bg-yellow font-semibold text-black" : "text-muted hover:text-foreground"}`}
        >
          {t(tab.label)}
        </button>
      ))}
    </div>
  );
}
