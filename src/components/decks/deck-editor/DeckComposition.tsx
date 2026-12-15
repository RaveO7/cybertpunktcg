"use client";

import { useTranslations } from "next-intl";
import { panelClass } from "@/components/decks/ui";
import { useNumberFormat } from "@/i18n/number-format";
import type { DeckAnalysis } from "@/lib/deck-rules";

const TYPES = ["Unit", "Program", "Gear"] as const;

/**
 * Part de chaque type (Unit, Program, Gear) puis de chaque affiliation (Merc, Braindance…) dans le deck,
 * Legends exclues. Une carte à plusieurs affiliations compte pour chacune : leur total peut dépasser 100 %.
 */
export function DeckComposition({ analysis }: { analysis: Pick<DeckAnalysis, "mainCount" | "typeCounts" | "tagCounts"> }) {
  const t = useTranslations();
  const fmt = useNumberFormat();
  const share = (count: number) => fmt.percent((count / analysis.mainCount) * 100);
  const tags = Object.entries(analysis.tagCounts).sort(([a, x], [b, y]) => y - x || a.localeCompare(b, "en"));
  const maxTag = Math.max(1, ...tags.map(([, count]) => count));
  return (
    <section className={`${panelClass} flex flex-col gap-4 p-4`} aria-labelledby="deck-composition">
      <h2 id="deck-composition" className="hud-label">
        {t("decks.composition")}
      </h2>
      <dl className="grid grid-cols-3 gap-2">
        {TYPES.map((type) => {
          const count = analysis.typeCounts[type] ?? 0;
          return (
            <div key={type} className="border border-line px-2 py-1.5">
              <dt className="truncate text-[12px] text-muted">{type}</dt>
              <dd className="font-mono tabular-nums">
                <span className="text-lg text-foreground">{share(count)}</span>
                <span className="ml-1.5 text-[12px] text-muted">{fmt.int(count)}</span>
              </dd>
            </div>
          );
        })}
      </dl>
      {tags.length > 0 ? (
        <div>
          <h3 className="hud-label mb-2">{t("decks.affiliations")}</h3>
          <dl className="flex flex-col gap-1.5">
            {tags.map(([tag, count]) => (
              <div key={tag} className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_3rem_1.5rem] items-center gap-2 text-[12px]">
                <dt className="truncate" title={tag}>
                  {tag}
                </dt>
                <span className="h-1.5 bg-line/60" aria-hidden="true">
                  <span className="block h-full bg-cyan/70" style={{ width: `${(count / maxTag) * 100}%` }} />
                </span>
                <dd className="text-right font-mono tabular-nums">{share(count)}</dd>
                <dd className="text-right font-mono tabular-nums text-muted">{fmt.int(count)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </section>
  );
}
