"use client";

import { type CSSProperties, type MouseEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { useModal } from "@/components/use-modal";
import { type Quad, quadAround, quadBounds } from "@/lib/card-recognition/geometry";
import { printingTitle } from "@/lib/cards/printings";
import type { CardDTO, PrintingDTO } from "@/lib/types";
import { PhotoFrames } from "./PhotoFrames";
import { printingLabel } from "./printing-label";
import { FrameEditor } from "./FrameEditor";
import { mainLanguage } from "./main-language";
import { PrintingSearch } from "./PrintingSearch";
import { type SpotState, SpotSuggestions } from "./SpotSuggestions";
import { type AnalysedPhoto, type EvaluatedCard, type MissedCard, type SpotSuggestion, usualCardWidth } from "./use-evaluation";

type Panel = { kind: "none" } | { kind: "compare"; id: string } | { kind: "replace"; id: string } | { kind: "add"; spot: { quad: Quad; missedId: string | null; state: SpotState } | null };

const ZOOMS = [1, 2, 3, 4];

/** Photo en grand : comparer chaque carte trouvée, la corriger, ou donner celle que l'application a ratée. */
export function PhotoDialog({
  photo,
  number,
  cards,
  missed,
  lot,
  printings,
  cardsById,
  initialCardId,
  initialMissed,
  onChoose,
  onRemove,
  onDismiss,
  onSuggest,
  onAdd,
  onClose,
}: {
  photo: AnalysedPhoto;
  number: number;
  /** Cartes de cette photo. */
  cards: EvaluatedCard[];
  missed: MissedCard[];
  /** Cartes de toutes les photos. */
  lot: EvaluatedCard[];
  printings: PrintingDTO[];
  cardsById: ReadonlyMap<string, CardDTO>;
  /** Carte à montrer à l'ouverture. */
  initialCardId: string | null;
  /** Carte non reconnue à identifier dès l'ouverture. */
  initialMissed: MissedCard | null;
  onChoose: (id: string, printingId: string) => void;
  onRemove: (id: string) => void;
  /** Place entourée à tort : ce n'est pas une carte. */
  onDismiss: (missedId: string) => void;
  onSuggest: (quad: Quad) => Promise<SpotSuggestion>;
  /** Renvoie l'identifiant de la carte ajoutée. */
  onAdd: (printingId: string, quad: Quad | null, cropUrl: string | null, missedId: string | null) => string;
  onClose: () => void;
}) {
  const t = useTranslations("evaluation");
  const titleId = useId();
  const [zoom, setZoom] = useState(initialCardId || initialMissed ? 2 : 1);
  const [panel, setPanel] = useState<Panel>(initialCardId ? { kind: "compare", id: initialCardId } : { kind: "none" });
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<HTMLButtonElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const pictureRef = useRef<HTMLDivElement>(null);
  useModal(overlayRef, { onClose, initialFocus: closeRef });

  const selected = panel.kind === "compare" || panel.kind === "replace" ? cards.find(({ id }) => id === panel.id) : undefined;
  const selectedId = selected?.id;
  const spot = panel.kind === "add" ? panel.spot : null;
  const framed = spot !== null;
  const missedId = spot?.missedId;
  const language = mainLanguage(lot);
  // La carte choisie reste visible quand le zoom change ou que le panneau du bas réduit la photo ; un cadre qu'on
  // ajuste, lui, ne fait pas bouger la photo.
  useEffect(() => {
    (selectedRef.current ?? frameRef.current)?.scrollIntoView({ block: "center", inline: "center" });
  }, [selectedId, framed, missedId, zoom]);
  useEffect(() => {
    if (initialMissed) identify(initialMissed.quad, initialMissed.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- à l'ouverture seulement
  }, []);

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
    if (event.detail === 0) {
      setPanel({ kind: "add", spot: null });
      return;
    }
    const point = {
      x: ((event.clientX - box.left) / box.width) * photo.width,
      y: photo.rows.top + ((event.clientY - box.top) / box.height) * photo.rows.height,
    };
    identify(quadAround(point, usualCardWidth(photo)), null);
  }

  /** Pose un cadre au milieu de la partie visible de la photo, à mettre sur une carte sans cadre ou cachée par d'autres. */
  function addFrame() {
    if (!viewRef.current || !pictureRef.current) return;
    const view = viewRef.current.getBoundingClientRect();
    const box = pictureRef.current.getBoundingClientRect();
    const middle = (low: number, high: number, start: number, size: number) => ((Math.max(low, start) + Math.min(high, start + size)) / 2 - start) / size;
    const center = {
      x: middle(view.left, view.right, box.left, box.width) * photo.width,
      y: photo.rows.top + middle(view.top, view.bottom, box.top, box.height) * photo.rows.height,
    };
    setPanel({ kind: "add", spot: { quad: quadAround(center, usualCardWidth(photo)), missedId: null, state: { status: "unplaced" } } });
  }

  /** Propose les cartes qui ressemblent à celle d'un endroit de la photo. */
  function identify(quad: Quad, missedId: string | null) {
    setPanel({ kind: "add", spot: { quad, missedId, state: { status: "searching" } } });
    // Réponse ignorée si l'utilisateur est passé à autre chose entre-temps.
    const show = (state: SpotState) =>
      setPanel((current) => (current.kind === "add" && current.spot?.quad === quad ? { kind: "add", spot: { quad, missedId, state } } : current));
    onSuggest(quad).then(
      (suggestion) => show({ status: "found", ...suggestion }),
      (error: unknown) => {
        // Remontée au suivi des erreurs ; la recherche par nom reste proposée.
        reportError(error);
        show({ status: "failed" });
      },
    );
  }

  function pick(printingId: string) {
    if (panel.kind === "replace") {
      onChoose(panel.id, printingId);
      setPanel({ kind: "compare", id: panel.id });
    } else if (panel.kind === "add") {
      // Cadre jamais mis sur la carte : il n'en montre pas la place.
      const placed = panel.spot?.state.status === "unplaced" ? null : panel.spot;
      const cropUrl = placed?.state.status === "found" ? placed.state.cropUrl : null;
      setPanel({ kind: "compare", id: onAdd(printingId, placed?.quad ?? null, cropUrl, placed?.missedId ?? null) });
    }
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

      <div ref={viewRef} className="scrollbar-hud min-h-0 flex-1 overflow-auto overscroll-contain">
        <div ref={pictureRef} className="relative mx-auto" style={{ width: `${zoom * 100}%`, maxWidth: `${zoom * 64}rem` }}>
          <PhotoFrames photo={photo} cards={cards} missed={missed.filter(({ id }) => id !== missedId)} alt={t("photoAlt")} selectedId={selectedId} />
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
          {/* Au-dessus des cartes : leur cadre mord souvent sur la voisine. */}
          {missed.map(({ id, quad }, i) =>
            id === missedId ? null : (
              <button
                key={id}
                type="button"
                aria-label={t("identify", { n: i + 1 })}
                onClick={() => identify(quad, id)}
                className="absolute"
                style={placeOf(quad)}
              />
            ),
          )}
          {spot ? <FrameEditor photo={photo} quad={spot.quad} frameRef={frameRef} onChange={(quad) => identify(quad, spot.missedId)} /> : null}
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
              <button type="button" onClick={addFrame} className="h-11 border border-line text-sm hover:border-cyan">
                {t("addCard")}
              </button>
            </>
          ) : panel.kind === "replace" || panel.kind === "add" ? (
            <>
              {spot ? <p className="text-sm text-muted">{t("frameHint")}</p> : null}
              {spot ? <SpotSuggestions state={spot.state} language={language} cardsById={cardsById} onPick={pick} /> : null}
              <PrintingSearch
                key={missedId ?? panel.kind}
                printings={printings}
                cardsById={cardsById}
                language={language}
                initialQuery={(panel.kind === "replace" && selected && cardsById.get(selected.printing.cardId)?.name) || ""}
                onPick={pick}
              />
              {spot?.missedId ? (
                <button
                  type="button"
                  onClick={() => {
                    if (spot.missedId) onDismiss(spot.missedId);
                    setPanel({ kind: "none" });
                  }}
                  className="h-11 border border-line text-sm text-muted hover:border-danger hover:text-danger"
                >
                  {t("notACard")}
                </button>
              ) : null}
            </>
          ) : (
            <>
              <p className="text-sm text-muted">{t("hint")}</p>
              <button type="button" onClick={addFrame} className="h-11 border border-line text-sm hover:border-cyan">
                {t("addCard")}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
