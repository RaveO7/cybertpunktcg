"use client";

import { useTranslations } from "next-intl";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";

/** Barre d'actions du mode ajout, au-dessus de la barre d'onglets : sélection en cours, annuler, ajouter. */
export function SelectionBar({
  filtersVisibility,
  draftCopies,
  draftCards,
  addError,
  rangeAnchor,
  adding,
  canCommit,
  commitLabel,
  onClear,
  onCommit,
}: {
  filtersVisibility: "auto" | "open" | "closed";
  draftCopies: number;
  draftCards: number;
  addError: string | null;
  rangeAnchor: string | null;
  adding: boolean;
  canCommit: boolean;
  commitLabel: string;
  onClear: () => void;
  onCommit: () => Promise<void> | void;
}) {
  const fmt = useDisplayFormat();
  const t = useTranslations();
  return (

    <div className="fixed inset-x-0 bottom-[var(--app-bottom-nav)] z-30 border-t border-yellow/60 bg-background/95 px-4 pt-3 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-var(--app-bottom-nav)))] backdrop-blur">
      <div
        className={`mx-auto flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3 ${
          filtersVisibility === "closed" ? "max-w-[80rem]" : "max-w-[1600px]"
        }`}
      >
        <div>
          <p className="font-medium" role="status">
            {draftCopies === 0
              ? t("cards.noneSelected")
              : t("cards.selectionSummary", { copies: fmt.int(draftCopies), copyNoun: t("common.copies", { n: draftCopies }), cards: fmt.int(draftCards), cardNoun: t("common.cards", { n: draftCards }) })}
          </p>
          <p className="text-sm text-danger empty:hidden" role="alert">
            {addError}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="h-11 shrink-0 whitespace-nowrap border border-line px-3 text-sm disabled:opacity-40 sm:px-4"
            onClick={onClear}
            disabled={(draftCards === 0 && !rangeAnchor) || adding}
          >
            {t("cards.cancelSelection")}
          </button>
          <button
            type="button"
            className="h-11 min-w-0 flex-1 truncate bg-yellow px-3 text-sm font-semibold text-black disabled:opacity-50 sm:flex-none sm:px-4 sm:text-base"
            disabled={!canCommit}
            onClick={() => void onCommit()}
          >
            {commitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
