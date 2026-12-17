"use client";

import { useActionState, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { todayInputValue } from "@/components/card-modal/shared";
import { useModal } from "@/components/use-modal";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";

/**
 * Dernière étape de la page d'ouverture : date d'ouverture et ajout des cartes notées à la collection,
 * puis enregistrement. Plein écran en bas sur téléphone, fenêtre centrée sur ordinateur.
 */
export function FinishOpeningDialog({
  productName,
  copies,
  minDate,
  onSubmit,
  onClose,
}: {
  productName: string;
  /** Exemplaires notés (0 : contenu non noté, on pourra compléter plus tard). */
  copies: number;
  /** Date d'achat du produit : l'ouverture ne peut pas la précéder. */
  minDate: string | null;
  onSubmit: (input: { openedAt: string; addToCollection: boolean }) => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations("sealed");
  const errorMessage = useApiErrorMessage();
  const titleId = useId();
  const dateId = useId();
  const [openedAt, setOpenedAt] = useState(todayInputValue());
  const [addToCollection, setAddToCollection] = useState(true);

  // Message d'erreur du dernier envoi (null : rien à signaler). En cas de succès, la page change.
  const [error, submitAction, saving] = useActionState<string | null>(async () => {
    try {
      await onSubmit({ openedAt, addToCollection });
      return null;
    } catch (submitError) {
      return errorMessage(submitError, t("failed"));
    }
  }, null);

  const overlayRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // Pas d'entrée d'historique : l'enregistrement se termine par un changement de page, que le retrait
  // différé de cette entrée (history.back) annulerait.
  useModal(overlayRef, { onClose, initialFocus: formRef, closeOnEscape: !saving, closeOnBack: false });

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <form
        ref={formRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        action={submitAction}
        className="pb-safe flex w-full max-w-md flex-col gap-4 border-t border-yellow/60 bg-panel px-4 pt-4 shadow-[0_-12px_40px_rgba(0,0,0,0.6)] outline-none sm:border sm:pb-4"
      >
        <h2 id={titleId} className="text-xl font-bold text-foreground">
          {t("titleOpen", { name: productName })}
        </h2>
        <p className="text-sm text-muted">{t("cardsCount", { count: copies })}</p>

        <div>
          <label htmlFor={dateId} className="mb-1.5 block text-sm font-semibold">
            {t("openedAt")}
          </label>
          <input
            id={dateId}
            type="date"
            required
            min={minDate ?? undefined}
            max={todayInputValue()}
            value={openedAt}
            onChange={(event) => setOpenedAt(event.target.value)}
            className="h-11 w-full border border-line-field bg-panel-2 px-3 font-mono text-base outline-none focus:border-cyan"
          />
        </div>

        {copies > 0 ? (
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-yellow"
              checked={addToCollection}
              onChange={(event) => setAddToCollection(event.target.checked)}
            />
            <span>
              {t("addToCollection")}
              <span className="block text-xs text-muted">{t("addToCollectionHint")}</span>
            </span>
          </label>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}

        <div className="grid grid-cols-2 gap-3 pb-3">
          <button type="button" className="h-12 border border-line text-base" onClick={onClose} disabled={saving}>
            {t("close")}
          </button>
          <button type="submit" disabled={saving || !openedAt} className="h-12 bg-yellow text-base font-semibold text-black disabled:opacity-50">
            {saving ? t("saving") : t("submitOpen")}
          </button>
        </div>
      </form>
    </div>
  );
}
