"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import { useModal } from "@/components/use-modal";

/**
 * Confirmation avant de quitter le mode ajout avec une sélection non enregistrée : la croix (ou Échap)
 * reste sur la page, « Enregistrer et quitter » ajoute la sélection, « Quitter sans enregistrer » l'efface.
 */
export function LeaveAddModeDialog({
  cardCount,
  onStay,
  onSave,
  onLeave,
}: {
  cardCount: number;
  onStay: () => void;
  onSave: () => void;
  onLeave: () => void;
}) {
  const t = useTranslations();
  const fmt = useDisplayFormat();
  const dialogRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  useModal(dialogRef, { onClose: onStay, initialFocus: saveRef });
  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-add-mode-title"
    >
      <div className="w-full max-w-md border border-yellow bg-panel p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="leave-add-mode-title" className="text-lg text-yellow">
            {t("cards.leaveTitle")}
          </h2>
          <button
            type="button"
            className="-mr-2 -mt-2 grid h-10 w-10 shrink-0 place-items-center text-muted hover:text-yellow"
            onClick={onStay}
            aria-label={t("cards.stay")}
            title={t("cards.stay")}
          >
            <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M5 5l10 10M15 5 5 15" />
            </svg>
          </button>
        </div>
        <p className="mt-2 text-sm leading-6 text-muted">
          {t("cards.leaveBody", { count: fmt.int(cardCount), noun: t("common.cards", { n: cardCount }), n: cardCount })}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="h-10 border border-line px-4 text-sm" onClick={onLeave}>
            {t("cards.leave")}
          </button>
          <button ref={saveRef} type="button" className="h-10 bg-yellow px-4 text-sm font-semibold text-black" onClick={onSave}>
            {t("cards.saveAndLeave")}
          </button>
        </div>
      </div>
    </div>
  );
}
