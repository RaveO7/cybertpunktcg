"use client";

import { useTranslations } from "next-intl";
import { colorDotClass } from "@/components/card-color";
import { Link, useRouter } from "@/i18n/navigation";
import { keyColors, type MetaFacets, type MetaFilter } from "@/lib/meta-decks/filters";
import type { MetaSort } from "@/lib/meta-decks/read";

/** Adresse de l'onglet Méta : tri, filtres et pages, valeurs par défaut omises. */
export function metaHref(sort: MetaSort, filter: MetaFilter, pages = 1) {
  return {
    pathname: "/decks/meta" as const,
    query: {
      ...(sort === "recent" ? {} : { sort }),
      ...(filter.colors ? { colors: filter.colors } : {}),
      ...(filter.legend ? { legend: filter.legend } : {}),
      ...(pages > 1 ? { pages: String(pages) } : {}),
    },
  };
}

/** Filtres de l'onglet Méta : combinaison de couleurs des Legends (rouge, rouge, jaune…) et Legend précise. */
export function MetaDeckFilters({ sort, filter, facets }: { sort: MetaSort; filter: MetaFilter; facets: MetaFacets }) {
  const t = useTranslations("decks.meta");
  const tColor = useTranslations("decks.meta.colorNames");
  const router = useRouter();
  const active = filter.colors != null || filter.legend != null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("filterColors")}>
        <span className="mr-1 text-xs text-muted">{t("filterColors")}</span>
        {facets.colors.map(({ key, count }) => {
          const selected = filter.colors === key;
          const colors = keyColors(key);
          return (
            <Link
              key={key}
              href={metaHref(sort, { ...filter, colors: selected ? null : key })}
              scroll={false}
              aria-current={selected ? "true" : undefined}
              aria-label={t("filterColorsOption", { colors: colors.map((color) => tColor(color)).join(", "), n: count })}
              className={`inline-flex items-center gap-1 border px-2 py-1 text-xs transition ${selected ? "border-yellow text-yellow" : "border-line text-muted hover:text-foreground"}`}
            >
              {colors.map((color, index) => (
                <span key={index} className={`h-2.5 w-2.5 rounded-full ${colorDotClass(color)}`} aria-hidden="true" />
              ))}
              <span className="ml-0.5 tabular-nums">{count}</span>
            </Link>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs text-muted">
          {t("filterLegend")}
          <select
            value={filter.legend ?? ""}
            onChange={(event) => router.push(metaHref(sort, { ...filter, legend: event.target.value || null }), { scroll: false })}
            className="border border-line bg-panel px-2 py-1.5 text-xs text-foreground"
          >
            <option value="">{t("filterAllLegends")}</option>
            {facets.legends.map(({ name, count }) => (
              <option key={name} value={name}>
                {name} ({count})
              </option>
            ))}
          </select>
        </label>
        {active ? (
          <Link href={metaHref(sort, { colors: null, legend: null })} scroll={false} className="text-xs font-semibold text-cyan hover:underline">
            {t("filterClear")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
