"use client";

import { useTranslations } from "next-intl";
import { panelClass } from "@/components/decks/ui";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import type { DeckAnalysis } from "@/lib/deck-rules";

const TYPES = [
  { type: "Unit", bar: "bg-cyan", text: "text-cyan" },
  { type: "Program", bar: "bg-yellow", text: "text-yellow" },
  { type: "Gear", bar: "bg-gain", text: "text-gain" },
] as const;

/** Teinte de la n-ième affiliation : l'angle d'or écarte au plus les teintes des rangs voisins, sans doublon visible. */
function tagHue(rank: number) {
  return (200 + rank * 137.508) % 360;
}

/**
 * Part de chaque type (Unit, Program, Gear), toujours visible, puis de chaque affiliation (Merc, Braindance…),
 * repliée par défaut. Legends exclues. Une carte à plusieurs affiliations compte pour chacune : leur total peut dépasser 100 %.
 */
export function DeckComposition({ analysis }: { analysis: Pick<DeckAnalysis, "mainCount" | "typeCounts" | "tagCounts"> }) {
  const t = useTranslations();
  const fmt = useDisplayFormat();
  const share = (count: number) => fmt.percent((count / analysis.mainCount) * 100);
  const tags = Object.entries(analysis.tagCounts).sort(([a, x], [b, y]) => y - x || a.localeCompare(b, "en"));
  const maxTag = Math.max(1, ...tags.map(([, count]) => count));
  return (
    <section className={`${panelClass} flex flex-col gap-4 p-4`} aria-labelledby="deck-composition">
      <h2 id="deck-composition" className="hud-label">
        {t("decks.composition")}
      </h2>
      <div className="flex h-2 overflow-hidden bg-line/60" aria-hidden="true">
        {TYPES.map(({ type, bar }) => (
          <span key={type} className={bar} style={{ width: `${((analysis.typeCounts[type] ?? 0) / analysis.mainCount) * 100}%` }} />
        ))}
      </div>
      <dl className="grid grid-cols-3 gap-2">
        {TYPES.map(({ type, bar, text }) => {
          const count = analysis.typeCounts[type] ?? 0;
          return (
            <div key={type} className="border border-line px-2 py-1.5">
              <dt className="flex items-center gap-1.5 truncate text-[12px] text-muted">
                <span className={`h-2 w-2 shrink-0 ${bar}`} aria-hidden="true" />
                {type}
              </dt>
              <dd className="font-mono tabular-nums">
                <span className={`text-lg ${text}`}>{share(count)}</span>
                <span className="ml-1.5 text-[12px] text-muted">{fmt.int(count)}</span>
              </dd>
            </div>
          );
        })}
      </dl>
      {tags.length > 0 ? (
        <details className="group border-t border-line pt-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 focus-visible:outline-2 focus-visible:outline-cyan [&::-webkit-details-marker]:hidden">
            <h3 className="hud-label">
              {t("decks.affiliations")} <span className="text-muted">{fmt.int(tags.length)}</span>
            </h3>
            <svg viewBox="0 0 16 16" className="h-4 w-4 text-muted transition group-open:rotate-180" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="m4 6 4 4 4-4" />
            </svg>
          </summary>
          <dl className="mt-3 flex flex-col gap-1.5">
            {tags.map(([tag, count], rank) => {
              // --chart-l : luminosité adaptée au thème clair ou sombre (globals.css).
              const color = `oklch(var(--chart-l) 0.15 ${tagHue(rank)})`;
              return (
                <div key={tag} className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_3rem_1.5rem] items-center gap-2 text-[12px]">
                  <dt className="flex items-center gap-1.5 truncate" title={tag}>
                    <span className="h-2 w-2 shrink-0" style={{ backgroundColor: color }} aria-hidden="true" />
                    {tag}
                  </dt>
                  <span className="h-1.5 bg-line/60" aria-hidden="true">
                    <span className="block h-full" style={{ width: `${(count / maxTag) * 100}%`, backgroundColor: color }} />
                  </span>
                  <dd className="text-right font-mono tabular-nums">{share(count)}</dd>
                  <dd className="text-right font-mono tabular-nums text-muted">{fmt.int(count)}</dd>
                </div>
              );
            })}
          </dl>
        </details>
      ) : null}
    </section>
  );
}
