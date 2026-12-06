"use client";

import { useTranslations } from "next-intl";
import { colorDotClass } from "@/components/card-color";
import { Stepper } from "@/components/decks/ui";
import { DECK_RULES, cardLabel, isLegal, type DeckAnalysis } from "@/lib/deck-rules";
import type { CardDTO } from "@/lib/types";

/** Sideboard du deck : jusqu'à 7 exemplaires, ajoutés depuis la fiche d'une carte. */
export function SideboardList({
  analysis,
  canAdd,
  onQuantity,
  onPreview,
}: {
  analysis: DeckAnalysis;
  canAdd: (card: CardDTO) => boolean;
  onQuantity: (cardId: string, quantity: number) => void;
  onPreview: (cardId: string, list: string[]) => void;
}) {
  const t = useTranslations();
  const ids = analysis.sideboard.map((line) => line.card.id);
  const copies = new Set(analysis.issues.flatMap((issue) => (issue.code === "copies" ? [issue.cardId] : [])));
  return (
    // Bordure cyan : le sideboard se distingue du deck principal.
    <section className="border border-cyan/40 bg-panel" aria-label={t("decks.sideboard")}>
      <h3 className="hud-label px-3 pt-3 pb-1 tabular-nums">
        {/* Couleur sur le span : .hud-label impose sa couleur au titre. */}
        <span className="text-cyan">{t("decks.sideboardCount", { n: analysis.sideboardCount, max: DECK_RULES.sideboard })}</span>
      </h3>
      {analysis.sideboard.length === 0 ? (
        <p className="px-3 pb-3 text-[12px] text-muted">{t("decks.sideboardEmpty", { max: DECK_RULES.sideboard })}</p>
      ) : (
        <ul className="pb-1.5">
          {analysis.sideboard.map((line) => {
            const label = cardLabel(line.card);
            const problem = !isLegal(line.card) || copies.has(line.card.id);
            return (
              <li key={line.card.id} className={`flex items-center gap-2 px-3 py-1 hover:bg-panel-2 ${problem ? "text-danger" : ""}`}>
                <span className="w-4 shrink-0 text-right font-mono text-sm tabular-nums text-cyan">{line.quantity}</span>
                <span className={`h-2 w-2 shrink-0 rounded-full ${colorDotClass(line.card.color)}`} aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => onPreview(line.card.id, ids)}
                  className="min-w-0 flex-1 truncate text-left text-sm hover:text-cyan"
                  title={label}
                  aria-label={t("decks.viewCard", { name: label })}
                >
                  {label}
                </button>
                <span className="w-5 shrink-0 text-center font-mono text-[12px] text-muted">{line.card.cost ?? ""}</span>
                <Stepper card={line.card} quantity={line.quantity} canAdd={canAdd(line.card)} onQuantity={onQuantity} compact sideboard />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
