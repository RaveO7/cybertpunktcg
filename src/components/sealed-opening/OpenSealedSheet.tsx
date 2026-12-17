"use client";

import { useActionState, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { todayInputValue } from "@/components/card-modal/shared";
import { useModal } from "@/components/use-modal";
import { OpeningContentsEditor } from "@/components/sealed-opening/OpeningContentsEditor";
import type { OpeningContents } from "@/components/sealed-opening/use-sealed-openings";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";
import type { CatalogDTO, PrintingDTO } from "@/lib/types";

export type OpeningDraft = { openedAt: string; contents: OpeningContents; addToCollection: boolean };

/**
 * Feuille d'ouverture d'un produit scellé (nouvelle ouverture ou correction) : date, cartes obtenues et
 * ajout à la collection. Plein écran en bas sur téléphone, fenêtre centrée sur ordinateur.
 */
export function OpenSealedSheet({
  productName,
  editing,
  initial,
  minDate,
  catalog,
  productPrintings,
  onSubmit,
  onClose,
}: {
  productName: string;
  /** Correction d'une ouverture existante (sinon : nouvelle ouverture). */
  editing: boolean;
  initial: { openedAt: string | null; contents: OpeningContents };
  /** Date d'achat du produit : l'ouverture ne peut pas la précéder. */
  minDate: string | null;
  catalog: CatalogDTO;
  /** Cartes que contient le produit, proposées en grille (vide : recherche dans tout le catalogue). */
  productPrintings: PrintingDTO[];
  onSubmit: (draft: OpeningDraft) => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations("sealed");
  const errorMessage = useApiErrorMessage();
  const titleId = useId();
  const dateId = useId();
  const [openedAt, setOpenedAt] = useState(initial.openedAt ?? todayInputValue());
  const [contents, setContents] = useState(initial.contents);
  const [addToCollection, setAddToCollection] = useState(true);

  // Message d'erreur du dernier envoi (null : rien à signaler).
  const [error, submitAction, saving] = useActionState<string | null>(async () => {
    try {
      await onSubmit({ openedAt, contents, addToCollection });
      onClose();
      return null;
    } catch (submitError) {
      return errorMessage(submitError, t("failed"));
    }
  }, null);

  const overlayRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // Focus sur la feuille elle-même : un champ focalisé ouvrirait le clavier du téléphone.
  useModal(overlayRef, { onClose, initialFocus: formRef, closeOnEscape: !saving });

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
        className={`pb-safe scrollbar-hud flex max-h-[92dvh] w-full ${productPrintings.length > 0 ? "max-w-5xl" : "max-w-xl"} flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain border-t border-yellow/60 bg-panel px-4 pt-2 shadow-[0_-12px_40px_rgba(0,0,0,0.6)] outline-none sm:border sm:pt-4 sm:pb-4`}
      >
        <div className="mx-auto h-1 w-10 shrink-0 rounded-full bg-line sm:hidden" aria-hidden />
        <h2 id={titleId} className="text-xl font-bold text-foreground">
          {editing ? t("titleEdit", { name: productName }) : t("titleOpen", { name: productName })}
        </h2>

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

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-semibold">{t("contents")}</legend>
          <OpeningContentsEditor catalog={catalog} productPrintings={productPrintings} contents={contents} onChange={setContents} />
        </fieldset>

        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-yellow"
            checked={addToCollection}
            onChange={(event) => setAddToCollection(event.target.checked)}
          />
          <span>
            {t("addToCollection")}
            <span className="block text-xs text-muted">
              {editing ? t("addToCollectionEditHint") : t("addToCollectionHint")}
            </span>
          </span>
        </label>

        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}

        {/* Toujours visibles en bas de la feuille, même au milieu d'une longue grille de cartes. */}
        <div className="sticky bottom-0 z-30 -mx-4 grid grid-cols-2 gap-3 border-t border-line bg-panel px-4 pt-3 pb-3">

          <button type="button" className="h-12 border border-line text-base" onClick={onClose} disabled={saving}>
            {t("close")}
          </button>
          <button type="submit" disabled={saving || !openedAt} className="h-12 bg-yellow text-base font-semibold text-black disabled:opacity-50">
            {saving ? t("saving") : editing ? t("submitEdit") : t("submitOpen")}
          </button>
        </div>
      </form>
    </div>
  );
}
