"use client";

import { useState, type RefObject } from "react";
import { useLocale, useTranslations } from "next-intl";
import { intlLocale } from "@/i18n/config";
import { useCollection } from "@/components/CollectionProvider";
import { conditionTone } from "@/components/card-modal/shared";
import { OpenSealedSheet, type OpeningDraft } from "@/components/sealed-opening/OpenSealedSheet";
import { SealedOpeningIntro, introImage } from "@/components/sealed-opening/SealedOpeningIntro";
import { useSealedOpenings } from "@/components/sealed-opening/use-sealed-openings";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";
import { productContentPrintings } from "@/lib/sealed-opening/product-contents";
import type { CatalogDTO, CollectionItemDTO, SealedOpeningDTO } from "@/lib/types";

type Sheet =
  | { kind: "intro"; line: CollectionItemDTO; imageSrc: string }
  | { kind: "open"; line: CollectionItemDTO }
  | { kind: "edit"; opening: SealedOpeningDTO };

const actionClass =
  "inline-flex h-9 items-center border px-3 text-xs transition focus-visible:outline-none focus-visible:ring-1 disabled:opacity-50";

/** Cartes que peut contenir le produit (vide : inconnues). */
function contentsOf(catalog: CatalogDTO, printingId: string) {
  const product = catalog.printings.find((printing) => printing.id === printingId);
  const card = product && catalog.cards.find((entry) => entry.id === product.cardId);
  return product && card ? productContentPrintings(card.canonicalName, product.language, catalog.printings) : [];
}

/** Fiche d'un produit scellé ouvrable : ouvrir un exemplaire d'une ligne, corriger ou annuler ses ouvertures. */
export function SealedOpeningsPanel({
  printingId,
  productName,
  items,
  titleId,
  figure,
}: {
  printingId: string;
  productName: string;
  /** Lignes de la collection pour ce produit. */
  items: CollectionItemDTO[];
  titleId: string;
  /** Image du produit sur la fiche : l'animation d'ouverture part d'elle. */
  figure: RefObject<HTMLElement | null>;
}) {
  const t = useTranslations("sealed");
  const locale = intlLocale(useLocale());
  const { catalog } = useCollection();
  const { openings, error: loadError, retry, open, update, cancel } = useSealedOpenings();
  const errorMessage = useApiErrorMessage();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [notice, setNotice] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);

  if (!catalog) return null;
  const mine = (openings ?? []).filter((opening) => opening.printingId === printingId);
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const dateOf = (day: string) => dateFormat.format(new Date(`${day}T00:00:00.000Z`));

  async function cancelOpening(opening: SealedOpeningDTO) {
    if (!window.confirm(t("cancelConfirm"))) return;
    setCancelling(opening.id);
    setNotice(null);
    try {
      await cancel(opening.id);
      setNotice({ tone: "info", text: t("cancelled") });
    } catch (cancelError) {
      setNotice({ tone: "error", text: errorMessage(cancelError, t("failed")) });
    } finally {
      setCancelling(null);
    }
  }

  async function submit(current: Exclude<Sheet, { kind: "intro" }>, draft: OpeningDraft) {
    setNotice(null);
    if (current.kind === "open") await open({ collectionItemId: current.line.id, ...draft });
    else await update(current.opening.id, draft);
  }

  return (
    <section className="hud-panel order-7 overflow-hidden md:order-none" aria-labelledby={`${titleId}-openings`}>
      <div className="border-b border-cyan/15 px-4 py-3 sm:px-5">
        <h3 id={`${titleId}-openings`} className="hud-label text-cyan">
          {t("panelTitle")}
        </h3>
        <p className="mt-1 text-xs text-muted">{t("panelHint")}</p>
      </div>

      <div className="flex flex-col gap-3 px-4 py-3 sm:px-5">
        {items.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {items.map((line) => (
              <li key={line.id}>
                <button
                  type="button"
                  className={`${actionClass} gap-2 border-yellow/60 text-yellow hover:bg-yellow/10 focus-visible:ring-yellow`}
                  onClick={() => {
                    const imageSrc = introImage(figure);
                    setSheet(imageSrc ? { kind: "intro", line, imageSrc } : { kind: "open", line });
                  }}
                  aria-label={t("openLineLabel", { condition: line.conditionCode, quantity: line.quantity })}
                >
                  {t("openLine")}
                  <span className={`px-1 font-mono ${conditionTone(line.conditionCode)}`}>
                    {t("lineSummary", { condition: line.conditionCode, quantity: line.quantity })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {loadError ? (
          <p className="flex flex-wrap items-center gap-3 text-sm text-danger" role="alert">
            {t("loadFailed")}
            <button type="button" className={`${actionClass} border-line text-foreground`} onClick={retry}>
              {t("retry")}
            </button>
          </p>
        ) : openings && mine.length === 0 ? (
          <p className="text-xs text-muted">{t("none")}</p>
        ) : (
          <ul className="flex flex-col">
            {mine.map((opening) => {
              const copies = opening.cards.reduce((sum, card) => sum + card.quantity, 0);
              const date = dateOf(opening.openedAt);
              return (
                <li key={opening.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line/50 py-2 first:border-t-0">
                  <span className="min-w-0 flex-1 text-sm">
                    {t("openedOn", { date })}
                    <span className="block text-xs text-muted">{t("cardsCount", { count: copies })}</span>
                  </span>
                  <button
                    type="button"
                    className={`${actionClass} border-line text-foreground hover:border-cyan focus-visible:ring-cyan`}
                    onClick={() => setSheet({ kind: "edit", opening })}
                    aria-label={t("editLabel", { date })}
                  >
                    {t("edit")}
                  </button>
                  <button
                    type="button"
                    className={`${actionClass} border-danger/35 text-danger hover:bg-danger/10 focus-visible:ring-danger`}
                    onClick={() => void cancelOpening(opening)}
                    disabled={cancelling === opening.id}
                    aria-label={t("cancelLabel", { date })}
                  >
                    {t("cancel")}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {notice ? (
          <p role={notice.tone === "error" ? "alert" : "status"} className={`text-sm ${notice.tone === "error" ? "text-danger" : "text-muted"}`}>
            {notice.text}
          </p>
        ) : null}
      </div>

      {sheet?.kind === "intro" ? (
        <SealedOpeningIntro
          figure={figure}
          imageSrc={sheet.imageSrc}
          productName={productName}
          onDone={() => setSheet({ kind: "open", line: sheet.line })}
          onCancel={() => setSheet(null)}
        />
      ) : sheet ? (
        <OpenSealedSheet
          productName={productName}
          editing={sheet.kind === "edit"}
          initial={
            sheet.kind === "edit"
              ? { openedAt: sheet.opening.openedAt, contents: sheet.opening.cards }
              : { openedAt: null, contents: [] }
          }
          minDate={sheet.kind === "edit" ? sheet.opening.purchasedAt : sheet.line.purchasedAt}
          catalog={catalog}
          productPrintings={contentsOf(catalog, printingId)}
          onSubmit={(draft) => submit(sheet, draft)}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </section>
  );
}
