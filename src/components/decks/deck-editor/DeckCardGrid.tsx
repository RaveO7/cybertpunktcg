"use client";

import { useTranslations } from "next-intl";
import { useNumberFormat } from "@/i18n/number-format";
import { CardImage } from "@/components/CardImage";
import { DECK_RULES, cardLabel, type DeckAnalysis, type DeckLine, type ShortfallLine } from "@/lib/deck-rules";
import { TYPE_ORDER } from "@/lib/reference-data";
import type { PrintingDTO } from "@/lib/types";

/** Vue du deck (hors modification) : ses cartes en images, par type, avec ce qu'on en possède. */
export function DeckCardGrid({
  analysis,
  preview,
  lineByCard,
  sideboardLineByCard,
  onPreview,
}: {
  analysis: DeckAnalysis;
  preview: Map<string, PrintingDTO>;
  lineByCard: Map<string, ShortfallLine>;
  /** Possession du sideboard : un exemplaire sert d'abord au deck principal (cf. sideboardShortfall). */
  sideboardLineByCard: Map<string, ShortfallLine>;
  onPreview: (cardId: string, list: string[]) => void;
}) {
  const t = useTranslations();
  const fmt = useNumberFormat();
  const known = TYPE_ORDER as readonly string[];
  const groups = [
    { key: "Legend", title: t("decks.legends"), lines: analysis.legends, owned: lineByCard },
    ...TYPE_ORDER.filter((type) => type !== "Legend").map((type) => ({
      key: type,
      title: type,
      lines: analysis.main.filter((line) => line.card.cardType === type),
      owned: lineByCard,
    })),
    {
      key: "other",
      title: t("decks.otherCards"),
      lines: analysis.main.filter((line) => !known.includes(line.card.cardType ?? "")),
      owned: lineByCard,
    },
  ].filter((group) => group.lines.length > 0);
  if (groups.length === 0 && analysis.sideboard.length === 0) return <p className="py-8 text-sm text-muted">{t("decks.emptyDeck")}</p>;
  // Sideboard toujours montré, ses places libres vides.
  groups.push({ key: "sideboard", title: t("decks.sideboard"), lines: analysis.sideboard, owned: sideboardLineByCard });
  // Navigation de l'aperçu (flèches) : dans l'ordre de l'affichage.
  const order = groups.flatMap((group) => group.lines.map((line) => line.card.id));
  const freeSlots = Math.max(0, DECK_RULES.sideboard - analysis.sideboardCount);

  return (
    <div className="flex flex-col gap-8">
      {groups.map((group) => (
        <section key={group.key} aria-labelledby={`deck-group-${group.key}`}>
          <h2 id={`deck-group-${group.key}`} className="mb-3 flex items-baseline gap-2 border-b border-line pb-2 text-lg text-cyan">
            {group.title}
            <span className="font-mono text-sm text-muted tabular-nums">
              {group.key === "sideboard"
                ? `${fmt.int(analysis.sideboardCount)}/${fmt.int(DECK_RULES.sideboard)}`
                : fmt.int(group.lines.reduce((sum, line) => sum + line.quantity, 0))}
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
  return (
    <li className="min-w-0">
      <button
        type="button"
        onClick={onPreview}
        aria-label={t("decks.viewCard", { name: label })}
        className="group block w-full cursor-zoom-in text-left focus-visible:outline-2 focus-visible:outline-cyan"
      >
        <span className="relative block">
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
          <span className="absolute top-2 right-2 bg-cyan px-1.5 py-0.5 font-mono text-xs font-semibold text-black tabular-nums">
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
