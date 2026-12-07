"use client";

import { useTranslations } from "next-intl";
import { colorDotClass } from "@/components/card-color";
import { chipClass } from "@/components/decks/ui";
import type { DeckLine } from "@/lib/deck-rules";
import {
  COST_BUCKETS,
  DECK_GROUP_BY,
  costBucket,
  deckColors,
  isDeckFilterEmpty,
  toggleValue,
  type DeckFilter,
  type DeckGroupBy,
} from "@/lib/deck-view";
import { TYPE_ORDER } from "@/lib/reference-data";

/** Barre au-dessus des cartes du deck : regroupement et filtres par couleur, coût et type. */
export function DeckViewControls({
  lines,
  filter,
  groupBy,
  shown,
  total,
  onFilter,
  onGroupBy,
}: {
  /** Toutes les cartes du deck (Legends, deck principal, sideboard) : seules leurs valeurs sont proposées. */
  lines: DeckLine[];
  filter: DeckFilter;
  groupBy: DeckGroupBy;
  shown: number;
  total: number;
  onFilter: (filter: DeckFilter) => void;
  onGroupBy: (groupBy: DeckGroupBy) => void;
}) {
  const t = useTranslations("decks.view");
  const colors = deckColors(lines);
  const costs = COST_BUCKETS.filter((bucket) => lines.some((line) => line.card.cost != null && costBucket(line.card.cost) === bucket));
  const types = TYPE_ORDER.filter((type) => lines.some((line) => line.card.cardType === type));
  const active = !isDeckFilterEmpty(filter);

  return (
    <div className="flex flex-col gap-3 border-b border-line pb-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="hud-label mr-1">{t("groupBy")}</span>
        <div className="flex border border-line" role="group" aria-label={t("groupBy")}>
          {DECK_GROUP_BY.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={groupBy === key}
              className={`h-9 px-3 text-xs transition ${groupBy === key ? "bg-cyan/15 text-foreground" : "text-muted hover:text-foreground"}`}
              onClick={() => onGroupBy(key)}
            >
              {t(`by.${key}`)}
            </button>
          ))}
        </div>
        <span className="ml-auto font-mono text-xs text-muted tabular-nums">
          {active ? t("shown", { shown, total }) : t("total", { total })}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("filters")}>
        {colors.map((color) => (
          <button
            key={color}
            type="button"
            aria-pressed={filter.colors.includes(color)}
            className={chipClass(filter.colors.includes(color))}
            onClick={() => onFilter({ ...filter, colors: toggleValue(filter.colors, color) })}
          >
            <span className={`h-2 w-2 rounded-full ${colorDotClass(color)}`} aria-hidden="true" />
            {color}
          </button>
        ))}
        {colors.length > 0 ? <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" /> : null}
        {costs.map((cost) => (
          <button
            key={cost}
            type="button"
            aria-pressed={filter.costs.includes(cost)}
            aria-label={t("costFilter", { cost: cost === 7 ? "7+" : String(cost) })}
            className={`${chipClass(filter.costs.includes(cost))} min-w-9 justify-center font-mono`}
            onClick={() => onFilter({ ...filter, costs: toggleValue(filter.costs, cost) })}
          >
            {cost === 7 ? "7+" : cost}
          </button>
        ))}
        {types.length > 0 ? <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" /> : null}
        {types.map((type) => (
          <button
            key={type}
            type="button"
            aria-pressed={filter.types.includes(type)}
            className={chipClass(filter.types.includes(type))}
            onClick={() => onFilter({ ...filter, types: toggleValue(filter.types, type) })}
          >
            {type}
          </button>
        ))}
        {active ? (
          <button
            type="button"
            className="ml-1 h-9 px-2 text-xs text-cyan underline-offset-2 hover:underline"
            onClick={() => onFilter({ colors: [], costs: [], types: [] })}
          >
            {t("reset")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
