import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { buttonClass } from "@/components/decks/ui";
import { useModal } from "@/components/use-modal";
import type { MetaDeckDTO } from "@/lib/meta-decks/read";

/** Toutes les cartes d'un deck méta ou préconstruit en images, Legends d'abord, avec leur quantité. */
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
        className="flex max-h-full w-full max-w-5xl flex-col border border-line bg-panel shadow-[0_30px_90px_rgba(0,0,0,0.6)]"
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
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-6">
            {lines.map((line) => (
              <li key={line.cardId} className="min-w-0">
                <div className="relative">
                  {line.imagePath ? (
                    <CardImage src={line.imagePath} alt={line.name} loading="lazy" className="aspect-[63/88] w-full rounded-md bg-black object-contain" />
                  ) : (
                    <span className="grid aspect-[63/88] w-full place-items-center rounded-md border border-dashed border-line p-1 text-center text-[11px] text-muted">
                      {line.name}
                    </span>
                  )}
                  <span className="absolute right-1 bottom-1 rounded-sm bg-black/85 px-1.5 py-0.5 font-mono text-xs font-bold text-yellow tabular-nums">
                    ×{line.quantity}
                  </span>
                </div>
                <p className="mt-1 truncate text-[12px]" title={line.name}>
                  {line.name}
                </p>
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
