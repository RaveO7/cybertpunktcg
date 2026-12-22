"use client";

import { type CSSProperties, type MouseEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { useModal } from "@/components/use-modal";
import { type Point, type Quad, quadBounds } from "@/lib/card-recognition/geometry";
import { printingTitle } from "@/lib/cards/printings";
import type { CardDTO, PrintingDTO } from "@/lib/types";
import { PhotoFrames } from "./PhotoFrames";
import { printingLabel } from "./printing-label";
import { PrintingSearch } from "./PrintingSearch";
import type { AnalysedPhoto, EvaluatedCard } from "./use-evaluation";

type Panel = { kind: "none" } | { kind: "compare"; id: string } | { kind: "replace"; id: string } | { kind: "add"; point: Point | null };

const ZOOMS = [1, 2, 3, 4];

/** Langue la plus fréquente du lot. */
function mainLanguage(cards: EvaluatedCard[]): string | undefined {
  const counts = new Map<string, number>();
  for (const { printing } of cards) counts.set(printing.language, (counts.get(printing.language) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Photo en grand : comparer chaque carte trouvée, la corriger, ou donner celle que l'application a ratée. */
export function PhotoDialog({
  photo,
  number,
  cards,
  lot,
  printings,
  cardsById,
  initialCardId,
  onChoose,
  onRemove,
  onAdd,
  onClose,
}: {
  photo: AnalysedPhoto;
  number: number;
  /** Cartes de cette photo. */
  cards: EvaluatedCard[];
  /** Cartes de toutes les photos. */
  lot: EvaluatedCard[];
  printings: PrintingDTO[];
  cardsById: ReadonlyMap<string, CardDTO>;
  /** Carte à montrer à l'ouverture. */
  initialCardId: string | null;
  onChoose: (id: string, printingId: string) => void;
  onRemove: (id: string) => void;
  /** Renvoie l'identifiant de la carte ajoutée. */
  onAdd: (printingId: string, point: Point | null) => string;
  onClose: () => void;
}) {
  const t = useTranslations("evaluation");
  const titleId = useId();
  const [zoom, setZoom] = useState(initialCardId ? 2 : 1);
  const [panel, setPanel] = useState<Panel>(initialCardId ? { kind: "compare", id: initialCardId } : { kind: "none" });
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  useModal(overlayRef, { onClose, initialFocus: closeRef });

  const selected = panel.kind === "compare" || panel.kind === "replace" ? cards.find(({ id }) => id === panel.id) : undefined;
  const selectedId = selected?.id;
  // La carte choisie reste visible quand le zoom change ou que le panneau du bas réduit la photo.
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "center", inline: "center" });
  }, [selectedId, zoom]);

  const placeOf = (quad: Quad): CSSProperties => {
    const { left, top, width, height } = quadBounds(quad);
    return {
      left: `${(left / photo.width) * 100}%`,
      top: `${((top - photo.rows.top) / photo.rows.height) * 100}%`,
      width: `${(width / photo.width) * 100}%`,
      height: `${(height / photo.rows.height) * 100}%`,
    };
  };

  function addAt(event: MouseEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    // detail 0 : bouton activé au clavier, sans position.
    const point =
      event.detail === 0
        ? null
        : {
            x: ((event.clientX - box.left) / box.width) * photo.width,
            y: photo.rows.top + ((event.clientY - box.top) / box.height) * photo.rows.height,
          };
    setPanel({ kind: "add", point });
  }

  const titleOf = (printing: PrintingDTO) => printingTitle(cardsById.get(printing.cardId), printing);
  const zoomButton = "grid size-11 place-items-center border border-line text-xl disabled:opacity-40";

  return (
    <div ref={overlayRef} role="dialog" aria-modal="true" aria-labelledby={titleId} className="pt-safe pb-safe fixed inset-0 z-[60] flex flex-col bg-background">
      <div className="flex items-center gap-2 border-b border-line p-2">
        <h2 id={titleId} className="min-w-0 flex-1 truncate pl-2 text-lg text-yellow">
          {t("photoTitle", { n: number })}
        </h2>
        <button type="button" className={zoomButton} aria-label={t("zoomOut")} disabled={zoom === ZOOMS[0]} onClick={() => setZoom(zoom - 1)}>
          −
        </button>
        <button type="button" className={zoomButton} aria-label={t("zoomIn")} disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => setZoom(zoom + 1)}>
          +
        </button>
        <button ref={closeRef} type="button" className={zoomButton} aria-label={t("close")} onClick={onClose}>
          ✕
        </button>
      </div>

      <div className="scrollbar-hud min-h-0 flex-1 overflow-auto overscroll-contain">
        <div className="relative mx-auto" style={{ width: `${zoom * 100}%`, maxWidth: `${zoom * 64}rem` }}>
          <PhotoFrames photo={photo} cards={cards} alt={t("photoAlt")} selectedId={selectedId} />
          <button type="button" aria-label={t("addHere")} onClick={addAt} className="absolute inset-0 cursor-crosshair" />
          {cards.map((card) =>
            card.quad ? (
              <button
                key={card.id}
                ref={card.id === selectedId ? selectedRef : undefined}
                type="button"
                aria-label={t("compare", { name: titleOf(card.printing) })}
                onClick={() => setPanel({ kind: "compare", id: card.id })}
                className="absolute"
                style={placeOf(card.quad)}
              />
            ) : null,
          )}
        </div>
      </div>

      <div className="scrollbar-hud max-h-[55dvh] shrink-0 overflow-y-auto overscroll-contain border-t border-line bg-panel p-4">
        <div className="mx-auto flex max-w-2xl flex-col gap-3">
          {panel.kind === "compare" && selected ? (
            <>
              <p className="text-sm">
                <span className="font-mono text-cyan">{selected.number}. </span>
                {titleOf(selected.printing)}
                <span className="block font-mono text-xs text-muted">{printingLabel(selected.printing)}</span>
              </p>
              <div className="flex justify-center gap-4">
                {selected.cropUrl ? (
                  <figure className="flex flex-col items-center gap-1">
                    {/* eslint-disable-next-line @next/next/no-img-element -- morceau de photo local (blob:) */}
                    <img src={selected.cropUrl} alt={t("onPhoto")} className="h-52 w-auto max-w-40 object-contain" />
                    <figcaption className="text-xs text-muted">{t("onPhoto")}</figcaption>
                  </figure>
                ) : null}
                {selected.printing.imagePath ? (
                  <figure className="flex flex-col items-center gap-1">
                    <CardImage src={selected.printing.imagePath} alt={t("found")} sizes="150px" className="h-52 w-auto max-w-40 object-contain" />
                    <figcaption className="text-xs text-muted">{t("found")}</figcaption>
                  </figure>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setPanel({ kind: "replace", id: selected.id })} className="h-11 bg-yellow text-sm font-semibold text-black">
                  {t("change")}
                </button>
                <button
                  type="button"
                  aria-label={t("remove", { name: titleOf(selected.printing) })}
                  onClick={() => {
                    onRemove(selected.id);
                    setPanel({ kind: "none" });
                  }}
                  className="h-11 border border-line text-sm text-muted hover:border-danger hover:text-danger"
                >
                  {t("removeShort")}
                </button>
              </div>
            </>
          ) : panel.kind === "replace" || panel.kind === "add" ? (
            <PrintingSearch
              key={panel.kind}
              printings={printings}
              cardsById={cardsById}
              language={mainLanguage(lot)}
              initialQuery={(panel.kind === "replace" && selected && cardsById.get(selected.printing.cardId)?.name) || ""}
              onPick={(printingId) => {
                if (panel.kind === "replace") onChoose(panel.id, printingId);
                setPanel({ kind: "compare", id: panel.kind === "replace" ? panel.id : onAdd(printingId, panel.point) });
              }}
            />
          ) : (
            <>
              <p className="text-sm text-muted">{t("hint")}</p>
              <button type="button" onClick={() => setPanel({ kind: "add", point: null })} className="h-11 border border-line text-sm hover:border-cyan">
                {t("addCard")}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
