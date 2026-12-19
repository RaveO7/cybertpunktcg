"use client";

import { useTranslations } from "next-intl";
import { useNumberFormat } from "@/i18n/number-format";
import { CardImage } from "@/components/CardImage";
import { useCardTilt } from "@/lib/client/use-card-tilt";
import { DECK_RULES, cardLabel, type DeckAnalysis, type DeckLine, type ShortfallLine } from "@/lib/deck-rules";
import { colorDotClass } from "@/components/card-color";
import { DeckViewControls } from "@/components/decks/deck-editor/DeckViewControls";
import { groupDeckLines, matchesDeckFilter, type DeckFilter, type DeckGroup, type DeckGroupBy } from "@/lib/deck-view";
import type { PrintingDTO } from "@/lib/types";

/** Vue du deck (hors modification) : ses cartes en images, regroupées et filtrées, avec ce qu'on en possède. */
export function DeckCardGrid({
  analysis,
  preview,
  lineByCard,
  sideboardLineByCard,
  filter,
  groupBy,
  onFilter,
  onGroupBy,
  onPreview,
}: {
  analysis: DeckAnalysis;
  preview: Map<string, PrintingDTO>;
  lineByCard: Map<string, ShortfallLine>;
  /** Possession du sideboard : un exemplaire sert d'abord au deck principal (cf. sideboardShortfall). */
  sideboardLineByCard: Map<string, ShortfallLine>;
  filter: DeckFilter;
  groupBy: DeckGroupBy;
  onFilter: (filter: DeckFilter) => void;
  onGroupBy: (groupBy: DeckGroupBy) => void;
  onPreview: (cardId: string, list: string[]) => void;
}) {
  const t = useTranslations();
  const fmt = useNumberFormat();
  const all = [...analysis.legends, ...analysis.main, ...analysis.sideboard];
  const keep = (lines: DeckLine[]) => lines.filter((line) => matchesDeckFilter(line.card, filter));
  const count = (lines: DeckLine[]) => lines.reduce((sum, line) => sum + line.quantity, 0);
  const groupTitle = (group: DeckGroup) => {
    if (group.value == null) {
      return t(groupBy === "color" ? "decks.view.noColor" : groupBy === "cost" ? "decks.view.noCost" : "decks.otherCards");
    }
    if (groupBy === "cost") return t("decks.cost", { n: group.value === 7 ? "7+" : String(group.value) });
    return String(group.value);
  };
  // Legends et sideboard restent à part ; seul le deck principal suit le regroupement choisi.
  const groups = [
    { key: "Legend", title: t("decks.legends"), color: null, lines: keep(analysis.legends), owned: lineByCard },
    ...groupDeckLines(keep(analysis.main), groupBy).map((group) => ({
      key: `${groupBy}-${group.key}`,
      title: groupTitle(group),
      color: groupBy === "color" && group.value != null ? String(group.value) : null,
      lines: group.lines,
      owned: lineByCard,
    })),
  ].filter((group) => group.lines.length > 0);
  const sideboardLines = keep(analysis.sideboard);
  const noMatch = groups.length === 0 && sideboardLines.length === 0;
  // Sideboard toujours montré, ses places libres vides (selon son total, filtre ou non).
  groups.push({ key: "sideboard", title: t("decks.sideboard"), color: null, lines: sideboardLines, owned: sideboardLineByCard });
  // Navigation de l'aperçu (flèches) : dans l'ordre de l'affichage.
  const order = groups.flatMap((group) => group.lines.map((line) => line.card.id));
  const freeSlots = Math.max(0, DECK_RULES.sideboard - analysis.sideboardCount);

  if (all.length === 0) return <p className="py-8 text-sm text-muted">{t("decks.emptyDeck")}</p>;
  return (
    <div className="flex flex-col gap-8">
      <DeckViewControls
        lines={all}
        filter={filter}
        groupBy={groupBy}
        shown={count(groups.flatMap((group) => group.lines))}
        total={count(all)}
        onFilter={onFilter}
        onGroupBy={onGroupBy}
      />
      {noMatch ? <p className="text-sm text-muted">{t("decks.view.noMatch")}</p> : null}
      {groups.map((group) => (
        <section key={group.key} aria-labelledby={`deck-group-${group.key}`}>
          <h2 id={`deck-group-${group.key}`} className="mb-3 flex items-baseline gap-2 border-b border-line pb-2 text-lg text-cyan">
            {group.color ? <span className={`h-2.5 w-2.5 self-center rounded-full ${colorDotClass(group.color)}`} aria-hidden="true" /> : null}
            {group.title}
            <span className="font-mono text-sm text-muted tabular-nums">
              {group.key === "sideboard" ? `${fmt.int(analysis.sideboardCount)}/${fmt.int(DECK_RULES.sideboard)}` : fmt.int(count(group.lines))}
            </span>
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 xl:grid-cols-5">
            {group.lines.map((line) => (
              <DeckTile
                key={line.card.id}
                line={line}
                printing={preview.get(line.card.id)}
                owned={group.owned.get(line.card.id)?.owned ?? 0}
                onPreview={() => onPreview(line.card.id, order)}
              />
            ))}
            {/* Places libres du sideboard : cadres vides, l'en-tête dit déjà « n/7 ». */}
            {group.key === "sideboard"
              ? Array.from({ length: freeSlots }, (_, slot) => (
                  <li key={`free-${slot}`} aria-hidden="true">
                    <span className="block aspect-[63/88] w-full rounded-lg border border-dashed border-cyan/40 bg-panel/60" />
                  </li>
                ))
              : null}
          </ul>
        </section>
      ))}
    </div>
  );
}

function DeckTile({
  line,
  printing,
  owned,
  onPreview,
}: {
  line: DeckLine;
  printing: PrintingDTO | undefined;
  owned: number;
  onPreview: () => void;
}) {
  const t = useTranslations();
  const label = cardLabel(line.card);
  const missing = Math.max(0, line.quantity - owned);
  const tilt = useCardTilt<HTMLButtonElement>();
  return (
    <li className="min-w-0">
      <button
        type="button"
        onClick={onPreview}
        {...tilt}
        aria-label={t("decks.viewCard", { name: label })}
        className="group block w-full cursor-zoom-in text-left focus-visible:outline-2 focus-visible:outline-cyan"
      >
        <span className="card-tilt relative block">
          {printing?.imagePath ? (
            <CardImage
              src={printing.imagePath}
              alt=""
              loading="lazy"
              className={`aspect-[63/88] w-full rounded-lg bg-black object-contain ring-1 transition group-hover:ring-2 group-hover:ring-cyan ${
                missing ? "ring-danger/70" : "ring-line"
              }`}
            />
          ) : (
            <span className="grid aspect-[63/88] w-full place-items-center rounded-lg bg-black text-xs text-muted">N/A</span>
          )}
          <span className="absolute top-0 right-0 rounded-tr-lg rounded-bl-md bg-cyan px-1 font-mono text-[10px] leading-3 sm:px-1.5 sm:text-xs sm:leading-4 font-semibold text-black tabular-nums">
            ×{line.quantity}
          </span>
          <span
            className={`absolute bottom-2 left-2 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums ${
              missing ? "bg-danger text-black" : "bg-black/85 text-gain"
            }`}
          >
            {missing ? t("decks.missingCount", { n: missing }) : `✓ ${owned}/${line.quantity}`}
          </span>
        </span>
        <span className="mt-1.5 block truncate text-[12px] text-foreground/85 group-hover:text-cyan" title={label}>
          {label}
        </span>
        <span className="block text-[11px] text-muted">{t("decks.ownedTitle", { owned, total: line.quantity })}</span>
      </button>
    </li>
  );
}
