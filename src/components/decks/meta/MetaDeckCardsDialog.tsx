import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { buttonClass } from "@/components/decks/ui";
import { RulesTextBody } from "@/components/RulesText";
import { useModal } from "@/components/use-modal";
import type { MetaDeckDTO } from "@/lib/meta-decks/read";

/** Toutes les cartes d'un deck méta ou préconstruit en liste : image à gauche, quantité, nom et texte de règles à droite, Legends d'abord. */
export function MetaDeckCardsDialog({ deck, title, onClose }: { deck: MetaDeckDTO; title: string; onClose: () => void }) {
  const t = useTranslations("decks");
  const titleId = useId();
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useModal(overlayRef, { onClose, initialFocus: closeRef });

  const legendIds = new Set(deck.legends.map((legend) => legend.cardId));
  const lines = [...deck.cards.filter((line) => legendIds.has(line.cardId)), ...deck.cards.filter((line) => !legendIds.has(line.cardId))];
  const total = deck.cards.reduce((sum, line) => sum + line.quantity, 0) + deck.unknownCards.reduce((sum, line) => sum + line.quantity, 0);

  return createPortal(
    <div ref={overlayRef} className="fixed inset-0 z-[60] grid place-items-center bg-black/80 p-2 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-full w-full max-w-3xl flex-col border border-line bg-panel shadow-[0_30px_90px_rgba(0,0,0,0.6)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line p-4">
          <h2 id={titleId} className="min-w-0 text-base font-bold text-yellow">
            {title} <span className="font-normal text-muted">· {t("meta.cardCount", { n: total })}</span>
          </h2>
          <button ref={closeRef} type="button" className={`${buttonClass} h-9 shrink-0 px-3 text-xs`} onClick={onClose}>
            {t("close")}
          </button>
        </div>
        <div className="overflow-y-auto p-4">
          <ul className="flex flex-col divide-y divide-line/60">
            {lines.map((line) => (
              <li key={line.cardId} className="flex gap-3 py-3 first:pt-0 sm:gap-4">
                {line.imagePath ? (
                  <CardImage
                    src={line.imagePath}
                    alt={line.name}
                    loading="lazy"
                    className="aspect-[63/88] w-24 shrink-0 self-start rounded-md bg-black object-contain sm:w-32"
                  />
                ) : (
                  <span className="grid aspect-[63/88] w-24 shrink-0 place-items-center self-start rounded-md border border-dashed border-line p-1 text-center text-[11px] text-muted sm:w-32">
                    {line.name}
                  </span>
                )}
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <p className="flex items-baseline gap-2 text-sm font-semibold text-foreground">
                    <span className="font-mono text-yellow tabular-nums">{line.quantity}×</span>
                    <span className="min-w-0">{line.name}</span>
                  </p>
                  {line.rulesText ? (
                    <RulesTextBody text={line.rulesText} className="space-y-1 text-[13px] leading-relaxed text-foreground/85" />
                  ) : (
                    <p className="text-xs text-muted">{t("meta.noRulesText")}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {deck.unknownCards.length > 0 ? (
            <ul className="mt-4 flex flex-col gap-1 text-xs text-yellow">
              {deck.unknownCards.map((line) => (
                <li key={line.name}>
                  <span className="font-mono tabular-nums">{line.quantity}×</span> {line.name}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
