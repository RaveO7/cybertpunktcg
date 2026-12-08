"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import type { ExampleCard } from "@/lib/rules/examples";
import { useExampleNote } from "@/lib/rules/use-rules";
import { useModal } from "@/components/use-modal";
import { CardSheet } from "@/components/CardSheet";

/**
 * Unité équipée cliquée sur le plateau : ses cartes (unité et Gear) restent affichées côte à côte ;
 * un clic sur l'une l'agrandit seule pour lire son texte, un autre clic revient aux deux.
 */
export function EquippedCardsDialog({ cards, onClose }: { cards: ExampleCard[]; onClose: () => void }) {
  const t = useTranslations("modal");
  const exampleNote = useExampleNote();
  const ref = useRef<HTMLDivElement>(null);
  const [zoomed, setZoomed] = useState<ExampleCard | null>(null);
  useModal(ref, { onClose });

  return createPortal(
    <div ref={ref} role="dialog" aria-modal="true" aria-label={cards[0].name} className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <button type="button" aria-label={t("close")} onClick={onClose} className="absolute inset-0 bg-background/85 backdrop-blur-sm" />
      <button
        type="button"
        onClick={onClose}
        aria-label={t("close")}
        className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center border border-line bg-panel text-lg text-foreground hover:border-cyan"
      >
        ×
      </button>
      {zoomed ? (
        <button
          type="button"
          onClick={() => setZoomed(null)}
          aria-label={t("backToCards")}
          className="relative cursor-zoom-out border border-cyan/60 bg-black shadow-[0_20px_50px_rgba(0,0,0,0.65)]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={zoomed.imagePath}
            alt={zoomed.name}
            // Le plus grand possible sans sortir de l'écran (largeur et hauteur), au format carte.
            className="aspect-card max-h-[85dvh] w-[min(90vw,calc(85dvh/1.4),36rem)] object-cover"
          />
        </button>
      ) : (
        <div className="relative grid w-[min(92vw,34rem)] grid-cols-2 items-start gap-3">
          {cards.map((card) => (
            <button
              key={card.href}
              type="button"
              onClick={() => setZoomed(card)}
              aria-label={t("zoomCard", { name: card.name })}
              className="cursor-zoom-in transition hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-cyan"
            >
              <CardSheet card={card} note={exampleNote(card)} />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
