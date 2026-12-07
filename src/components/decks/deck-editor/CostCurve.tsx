"use client";

import { useTranslations } from "next-intl";
import { panelClass } from "@/components/decks/ui";

/** Sans onToggleCost (deck en modification), les barres ne filtrent pas. */
export function CostCurve({
  curve,
  selected = [],
  onToggleCost,
}: {
  curve: number[];
  selected?: number[];
  onToggleCost?: (cost: number) => void;
}) {
  const t = useTranslations();
  const max = Math.max(1, ...curve);
  return (
    <section className={`${panelClass} p-4`} aria-labelledby="deck-curve">
      <h2 id="deck-curve" className="hud-label">
        {t("decks.curve")}
      </h2>
      <ol className="mt-3 grid h-24 grid-cols-8 items-end gap-1.5">
        {curve.map((count, cost) => {
          const label = t("decks.curveBar", { cost: cost === 7 ? "7+" : String(cost), n: count });
          const active = selected.includes(cost);
          // Une colonne cochée reste vive, les autres s'estompent.
          const dimmed = selected.length > 0 && !active;
          const bar = (
            <>
              <span className="font-mono text-[10px] tabular-nums text-muted">{count || ""}</span>
              <span
                className={`w-full transition group-hover:bg-cyan ${active ? "bg-cyan" : dimmed ? "bg-cyan/25" : "bg-cyan/70"}`}
                style={{ height: `${(count / max) * 65}%`, minHeight: count ? 2 : 0 }}
              />
              <span className={`font-mono text-[12px] ${active ? "text-cyan" : "text-muted"}`}>{cost === 7 ? "7+" : cost}</span>
            </>
          );
          return (
            <li key={cost} className="h-full">
              {onToggleCost && count > 0 ? (
                <button
                  type="button"
                  aria-pressed={active}
                  aria-label={label}
                  className="flex h-full w-full flex-col items-center justify-end gap-1 group focus-visible:outline-2 focus-visible:outline-cyan"
                  onClick={() => onToggleCost(cost)}
                >
                  {bar}
                </button>
              ) : (
                <span className="flex h-full flex-col items-center justify-end gap-1" aria-label={label}>
                  {bar}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
