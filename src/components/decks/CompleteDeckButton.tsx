"use client";

import { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { buttonClass, primaryClass } from "@/components/decks/ui";
import { useModal } from "@/components/use-modal";
import {
  defaultChoice,
  pickPrinting,
  preferredLanguage,
  type PrintingChoice,
  type PrintingEdition,
  type PrintingLanguage,
} from "@/lib/cards/default-printing";
import type { PrintingDTO } from "@/lib/types";

/** Exemplaires manquants d'une carte du deck. */
export type MissingCopies = { cardId: string; quantity: number };

type Status = { ok: true; added: number } | { ok: false; message: string };

/**
 * « Compléter ma collection » : après confirmation, ajoute d'un coup les exemplaires manquants du deck
 * (état NM), dans le tirage par défaut ou celui choisi (langue, édition) sous « + ».
 */
export function CompleteDeckButton({
  missing,
  printingsByCard,
  starterSet,
}: {
  missing: MissingCopies[];
  printingsByCard: Map<string, PrintingDTO[]>;
  /** Set Retail anglais du starter deck affiché (tirage Beta par défaut). */
  starterSet?: string;
}) {
  const t = useTranslations("decks");
  const locale = useLocale();
  const collection = useCollection();
  const [choice, setChoice] = useState<PrintingChoice | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const copies = missing.reduce((sum, line) => sum + line.quantity, 0);
  if (!collection.user || copies === 0) {
    return status?.ok ? <p role="status" className="text-xs text-gain">{t("completeCollection.done", { n: status.added })}</p> : null;
  }

  function open() {
    setStatus(null);
    const language = preferredLanguage(collection.items, collection.catalog?.printings ?? [], locale);
    setChoice(defaultChoice(language, starterSet));
  }

  async function confirm(picked: PrintingChoice) {
    const lines = missing.flatMap((line) => {
      const printing = pickPrinting(printingsByCard.get(line.cardId) ?? [], picked, starterSet);
      return printing ? [{ printingId: printing.id, quantity: line.quantity }] : [];
    });
    try {
      await collection.saveBatch({ conditionCode: "NM", lines });
      setChoice(null);
      setStatus({ ok: true, added: lines.reduce((sum, line) => sum + line.quantity, 0) });
    } catch (error) {
      setStatus({ ok: false, message: error instanceof Error ? error.message : t("failed") });
    }
  }

  return (
    <>
      <button type="button" className={`${buttonClass} h-8 px-2 text-xs`} onClick={open}>
        {t("completeCollection.button")}
      </button>
      {status?.ok ? <span role="status" className="text-xs text-gain">{t("completeCollection.done", { n: status.added })}</span> : null}
      {choice ? (
        <CompleteDeckDialog
          copies={copies}
          cards={missing.length}
          choice={choice}
          error={status && !status.ok ? status.message : null}
          onChoice={setChoice}
          onConfirm={() => confirm(choice)}
          onCancel={() => setChoice(null)}
        />
      ) : null}
    </>
  );
}

function CompleteDeckDialog({
  copies,
  cards,
  choice,
  error,
  onChoice,
  onConfirm,
  onCancel,
}: {
  copies: number;
  cards: number;
  choice: PrintingChoice;
  error: string | null;
  onChoice: (choice: PrintingChoice) => void;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}) {
  const t = useTranslations("decks");
  const titleId = useId();
  const optionsId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [pending, setPending] = useState(false);
  useModal(overlayRef, { onClose: onCancel, initialFocus: cancelRef, closeOnEscape: !pending });

  // Le français n'existe qu'en Retail : l'édition n'a alors pas de choix.
  const edition: PrintingEdition = choice.language === "fr" ? "retail" : choice.edition;
  const languageLabel = { en: t("completeCollection.english"), fr: t("completeCollection.french") } satisfies Record<PrintingLanguage, string>;
  const editionLabel = { beta: "Beta", retail: "Retail" } satisfies Record<PrintingEdition, string>;
  const segment = (selected: boolean) =>
    `h-9 flex-1 border px-3 text-sm transition disabled:opacity-40 ${selected ? "border-yellow bg-yellow text-black" : "border-line text-muted hover:border-cyan hover:text-foreground"}`;

  async function submit() {
    setPending(true);
    try {
      await onConfirm();
    } finally {
      setPending(false);
    }
  }

  return createPortal(
    <div ref={overlayRef} className="fixed inset-0 z-[60] grid place-items-center bg-black/80 p-4" onClick={pending ? undefined : onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex w-full max-w-md flex-col gap-4 border border-line bg-panel p-5 shadow-[0_30px_90px_rgba(0,0,0,0.6)]"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="text-lg font-bold text-yellow">
          {t("completeCollection.title")}
        </h2>
        <p className="text-sm text-muted">{t("completeCollection.message", { copies, cards })}</p>
        <div className="flex items-center gap-2 border border-line/60 px-3 py-2 text-sm">
          <span className="text-muted">{t("completeCollection.printing")}</span>
          <span className="font-semibold text-foreground">
            {editionLabel[edition]} · {languageLabel[choice.language]}
          </span>
          <button
            type="button"
            className="ml-auto grid h-8 w-8 place-items-center border border-line text-lg leading-none text-muted hover:border-cyan hover:text-foreground"
            aria-expanded={showOptions}
            aria-controls={optionsId}
            aria-label={t("completeCollection.choose")}
            title={t("completeCollection.choose")}
            onClick={() => setShowOptions(!showOptions)}
          >
            {showOptions ? "−" : "+"}
          </button>
        </div>
        {showOptions ? (
          <div id={optionsId} className="flex flex-col gap-3">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="hud-label mb-1.5">{t("completeCollection.language")}</legend>
              <div className="flex gap-2">
                {(["en", "fr"] as const).map((language) => (
                  <button
                    key={language}
                    type="button"
                    aria-pressed={choice.language === language}
                    className={segment(choice.language === language)}
                    onClick={() => onChoice({ ...choice, language })}
                  >
                    {languageLabel[language]}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="hud-label mb-1.5">{t("completeCollection.edition")}</legend>
              <div className="flex gap-2">
                {(["beta", "retail"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={edition === value}
                    disabled={choice.language === "fr"}
                    className={segment(edition === value)}
                    onClick={() => onChoice({ ...choice, edition: value })}
                  >
                    {editionLabel[value]}
                  </button>
                ))}
              </div>
              {choice.language === "fr" ? <p className="text-xs text-muted">{t("completeCollection.frenchRetailOnly")}</p> : null}
            </fieldset>
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button ref={cancelRef} type="button" className={buttonClass} disabled={pending} onClick={onCancel}>
            {t("cancel")}
          </button>
          <button type="button" className={primaryClass} disabled={pending} onClick={() => void submit()}>
            {t("completeCollection.confirm")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
