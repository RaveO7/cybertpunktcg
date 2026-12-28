"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type MutableRefObject,
} from "react";
import { CardTile } from "@/components/CardTile";
import { useHoverCapable } from "@/lib/client/use-hover-capable";
import type { CardDTO, PrintingDTO } from "@/lib/types";

const META_HEIGHT = 120;
/** Ligne − quantité + sous la carte (hauteur et marge). */
const STEPPER_HEIGHT = 52;
const OVERSCAN_PX = 3000;

/**
 * Rangées rendues hors de l'écran, de chaque côté : environ 3 000 px d'avance. Un défilement rapide au doigt
 * continue pendant que le fil principal est occupé (rendu des rangées qui entrent) : avec 4 rangées
 * (~1 700 px sur téléphone), il dépassait les rangées prêtes et l'écran restait noir.
 */
export function overscanRows(rowHeight: number) {
  return Math.max(4, Math.ceil(OVERSCAN_PX / rowHeight));
}

export type CardGridLayout = {
  cols: number;
  gap: number;
  gapY: number;
  colWidth: number;
  rowHeight: number;
  originX: number;
  originY: number;
  count: number;
};

/**
 * « hidden » compte aussi : une fenêtre ouverte (tiroir de filtres) bloque ainsi le défilement de <main>. Sans
 * lui, un filtre choisi dans le tiroir faisait perdre le conteneur, et les rangées ne suivaient plus le défilement.
 */
function nearestScrollParent(node: HTMLElement | null): HTMLElement | null {
  let current = node?.parentElement ?? null;
  while (current) {
    const { overflowY } = getComputedStyle(current);
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay" || overflowY === "hidden") {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

function contentOffsetInScrollParent(node: HTMLElement, scrollParent: HTMLElement) {
  const nodeRect = node.getBoundingClientRect();
  const parentRect = scrollParent.getBoundingClientRect();
  return {
    x: Math.round(scrollParent.scrollLeft + nodeRect.left - parentRect.left),
    y: Math.round(scrollParent.scrollTop + nodeRect.top - parentRect.top),
  };
}

export function cardIdsInBox(
  items: Pick<PrintingDTO, "id">[],
  layout: CardGridLayout | null,
  box: { left: number; top: number; right: number; bottom: number },
) {
  if (!layout || layout.count === 0 || layout.colWidth <= 0 || layout.rowHeight <= 0) return [];
  const strideX = layout.colWidth + layout.gap;
  const strideY = layout.rowHeight;
  const cardHeight = layout.rowHeight - layout.gapY;
  const ids: string[] = [];
  for (let index = 0; index < layout.count; index += 1) {
    const col = index % layout.cols;
    const row = Math.floor(index / layout.cols);
    const left = layout.originX + col * strideX;
    const top = layout.originY + row * strideY;
    const right = left + layout.colWidth;
    const bottom = top + cardHeight;
    if (left < box.right && right > box.left && top < box.bottom && bottom > box.top) {
      ids.push(items[index].id);
    }
  }
  return ids;
}

/**
 * Emplacements de cartes dessinés en fond de grille (écran tactile). Le compositeur les peint même quand le
 * fil principal est en retard sur un défilement rapide : on voit des silhouettes de cartes au lieu d'un
 * fond noir, le temps que les rangées soient rendues par-dessus.
 */
export function placeholderBackground({
  colWidth,
  gap,
  rowHeight,
  gapY,
}: {
  colWidth: number;
  gap: number;
  rowHeight: number;
  gapY: number;
}) {
  const tileHeight = rowHeight - gapY;
  return {
    // Couche du dessus : l'espace entre deux rangées ; dessous : les colonnes de cartes.
    backgroundImage: `linear-gradient(to bottom, transparent ${tileHeight}px, var(--background) ${tileHeight}px), linear-gradient(to right, var(--hud-border) ${colWidth}px, transparent ${colWidth}px)`,
    backgroundSize: `100% ${rowHeight}px, ${colWidth + gap}px 100%`,
  };
}

/** Première rangée de la grille : visible sans défiler, ses images (dont celle du LCP) partent en priorité. */
export function isPriorityCard(index: number, cols: number) {
  return index < cols;
}

/** Official /cards sizing — only when filters are collapsed */
function columnsOfficial(width: number) {
  if (width >= 1024) return 4;
  if (width >= 768) return 3;
  return 2;
}

function gapOfficial(cols: number) {
  return cols >= 4 ? 20 : 16;
}

function rowGapOfficial() {
  return 20;
}

/** Previous layout with the filter sidebar open */
function columnsWithFilters(width: number) {
  if (width >= 1024) return 4;
  if (width >= 640) return 3;
  return 2;
}

function gapWithFilters(cols: number) {
  return cols >= 3 ? 24 : 20;
}

function rowGapWithFilters() {
  return 28;
}

/** Téléphone : deux colonnes serrées pour garder des cartes lisibles. */
const COMPACT_WIDTH = 480;

function layoutFor(width: number, filtersCollapsed: boolean) {
  if (width < COMPACT_WIDTH) return { cols: 2, gap: 12, gapY: 16 };
  if (filtersCollapsed) {
    const cols = columnsOfficial(width);
    const gap = gapOfficial(cols);
    const gapY = rowGapOfficial();
    return { cols, gap, gapY };
  }
  const cols = columnsWithFilters(width);
  const gap = gapWithFilters(cols);
  const gapY = rowGapWithFilters();
  return { cols, gap, gapY };
}

export function VirtualCardGrid({
  items,
  cardsById,
  ownership,
  draft,
  rangeAnchor,
  addMode,
  filtersCollapsed = false,
  layoutRef,
  onCardClick,
  onCardContextMenu,
  onQueue,
  onUnqueue,
  isFavorite,
  favoritesReady = false,
  onToggleFavorite,
  onStep,
  focusIndex = 0,
  focusRequest = 0,
  selecting = false,
  onTileFocus,
  onGridKeyDown,
  onGridKeyUp,
}: {
  items: PrintingDTO[];
  cardsById: Map<string, CardDTO>;
  ownership: (printingId: string) => number;
  draft: Record<string, number>;
  rangeAnchor: string | null;
  addMode: boolean;
  filtersCollapsed?: boolean;
  layoutRef?: MutableRefObject<CardGridLayout | null>;
  onCardClick: (event: MouseEvent, printingId: string) => void;
  onCardContextMenu: (event: MouseEvent, printingId: string) => void;
  onQueue: (printingId: string) => void;
  onUnqueue: (printingId: string) => void;
  isFavorite?: (printingId: string) => boolean;
  favoritesReady?: boolean;
  onToggleFavorite?: (printingId: string) => void;
  /** − et + sur chaque carte ; absent : pas de boutons. */
  onStep?: (printingId: string, amount: 1 | -1) => void;
  /** Seule carte atteinte par Tab (tabindex mobile). */
  focusIndex?: number;
  /** Change quand le clavier déplace le focus : la carte est amenée à l'écran et focalisée. */
  focusRequest?: number;
  selecting?: boolean;
  onTileFocus?: (event: FocusEvent<HTMLElement>) => void;
  onGridKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  onGridKeyUp?: (event: KeyboardEvent<HTMLElement>) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const halo = useHoverCapable();
  const [width, setWidth] = useState(0);
  const [scrollMargin, setScrollMargin] = useState(0);
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);

  const { cols, gap, gapY } = layoutFor(width || 640, filtersCollapsed);
  const colWidth = width > 0 ? (width - gap * (cols - 1)) / cols : 200;
  const metaHeight = META_HEIGHT + (onStep ? STEPPER_HEIGHT : 0);
  const rowHeight = Math.ceil(colWidth * (3.5 / 2.5) + metaHeight + gapY);
  const rowCount = Math.ceil(items.length / cols) || 0;
  // Image de la tuile : largeur de colonne moins la bordure de .hud-panel (1 px de chaque côté).
  const imageSizes = `${Math.ceil(colWidth) - 2}px`;

  // After mount: ResizeObserver/setState must not race Suspense Placement.
  useEffect(() => {
    const node = listRef.current;
    if (!node) return;

    const scrollParent = nearestScrollParent(node);
    setScrollElement(scrollParent);

    const writeLayout = () => {
      if (!layoutRef) return;
      const rect = node.getBoundingClientRect();
      const next = layoutFor(node.clientWidth || 640, filtersCollapsed);
      const nextColWidth =
        node.clientWidth > 0 ? (node.clientWidth - next.gap * (next.cols - 1)) / next.cols : 200;
      const nextRowHeight = Math.ceil(nextColWidth * (3.5 / 2.5) + metaHeight + next.gapY);
      // Viewport coords so marquee hit-testing stays aligned while main scrolls.
      layoutRef.current = {
        cols: next.cols,
        gap: next.gap,
        gapY: next.gapY,
        colWidth: nextColWidth,
        rowHeight: nextRowHeight,
        originX: rect.left,
        originY: rect.top,
        count: items.length,
      };
    };

    const updateSize = () => {
      const nextWidth = node.clientWidth;
      const nextMargin = scrollParent
        ? contentOffsetInScrollParent(node, scrollParent).y
        : Math.round(node.getBoundingClientRect().top + window.scrollY);
      setWidth((current) => (current === nextWidth ? current : nextWidth));
      setScrollMargin((current) => (current === nextMargin ? current : nextMargin));
      writeLayout();
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(node);
    // Pas de mise à jour au défilement : le lasso relit lui-même l'origine de la grille, et la relire ici
    // forçait un calcul de mise en page à chaque événement.
    window.addEventListener("resize", updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateSize);
    };
  }, [filtersCollapsed, items.length, layoutRef, metaHeight]);

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollElement,
    estimateSize: () => rowHeight,
    overscan: overscanRows(rowHeight),
    scrollMargin,
    useFlushSync: false,
  });

  useEffect(() => {
    virtualizer.measure();
    // measure() vide le cache : les lignes déjà montées doivent être re-mesurées,
    // sinon elles retombent sur l'estimation et se chevauchent.
    virtualizer.elementsCache.forEach((node) => {
      if (node.isConnected) virtualizer.measureElement(node);
    });
  }, [rowHeight, cols, virtualizer]);

  // Carte demandée au clavier : on fait défiler jusqu'à sa ligne, puis on la focalise une fois rendue.
  useEffect(() => {
    if (focusRequest === 0) return;
    const index = focusIndex;
    const id = items[index]?.id;
    if (!id) return;
    virtualizer.scrollToIndex(Math.floor(index / cols), { align: "auto" });
    let frame = 0;
    let tries = 0;
    const focus = () => {
      const button = listRef.current?.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(id)}"] > button`);
      if (button) button.focus({ preventScroll: true });
      else if (tries++ < 10) frame = requestAnimationFrame(focus);
    };
    frame = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seulement à chaque demande
  }, [focusRequest]);

  // Carte du tabindex mobile hors des lignes rendues : la première carte rendue la remplace, pour
  // que Tab entre toujours dans la grille.
  const virtualRows = virtualizer.getVirtualItems();
  const firstRendered = virtualRows.length > 0 ? virtualRows[0].index * cols : 0;
  const lastRendered = virtualRows.length > 0 ? (virtualRows[virtualRows.length - 1].index + 1) * cols - 1 : -1;
  const tabbable = focusIndex >= firstRendered && focusIndex <= lastRendered ? focusIndex : firstRendered;

  let gridClass = "grid grid-cols-2";
  if (cols === 3) gridClass = "grid grid-cols-3";
  if (cols === 4) gridClass = "grid grid-cols-4";

  return (
    <div
      ref={listRef}
      data-card-grid=""
      className={addMode ? "relative cursor-crosshair pb-28 select-none" : "relative"}
      style={{
        height: `${virtualizer.getTotalSize()}px`,
        ...(halo ? null : placeholderBackground({ colWidth, gap, rowHeight, gapY })),
      }}
      onFocus={onTileFocus}
      onKeyDown={onGridKeyDown}
      onKeyUp={onGridKeyUp}
    >
      {virtualRows.map((virtualRow) => {
        const start = virtualRow.index * cols;
        const rowItems = items.slice(start, start + cols);
        return (
          <div
            key={virtualRow.key}
            data-index={virtualRow.index}
            ref={virtualizer.measureElement}
            className={gridClass}
            style={{
              position: "absolute",
              top: `${virtualRow.start - scrollMargin}px`,
              left: 0,
              width: "100%",
              columnGap: gap,
              paddingBottom: gapY,
              // Fond opaque : cache les emplacements dessinés sous la rangée (leur hauteur est estimée).
              background: halo ? undefined : "var(--background)",
            }}
          >
            {rowItems.map((printing, column) => (
              <CardTile
                key={printing.id}
                priority={isPriorityCard(start + column, cols)}
                printing={printing}
                card={cardsById.get(printing.cardId)}
                ownedQty={ownership(printing.id)}
                queued={draft[printing.id] ?? 0}
                active={printing.id === rangeAnchor}
                onClick={(event) => onCardClick(event, printing.id)}
                onContextMenu={(event) => onCardContextMenu(event, printing.id)}
                onQueue={() => onQueue(printing.id)}
                onUnqueue={() => onUnqueue(printing.id)}
                addMode={addMode}
                favorite={isFavorite?.(printing.id) ?? false}
                favoriteReady={favoritesReady}
                onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(printing.id) : undefined}
                onStep={onStep ? (amount) => onStep(printing.id, amount) : undefined}
                tabIndex={start + column === tabbable ? 0 : -1}
                pressed={selecting ? (draft[printing.id] ?? 0) > 0 : undefined}
                imageSizes={imageSizes}
                halo={halo}
              />
            ))}
            {rowItems.length < cols
              ? Array.from({ length: cols - rowItems.length }, (_, index) => (
                  <div key={`pad-${virtualRow.index}-${index}`} aria-hidden="true" />
                ))
              : null}
          </div>
        );
      })}
    </div>
  );
}
