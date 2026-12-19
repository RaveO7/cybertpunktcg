"use client";

import { useCallback, useMemo, useState, type MouseEvent } from "react";
import type { InvestmentLine, InvestmentPosition } from "@/lib/investment/portfolio";

/**
 * Sélection d'exemplaires dans le détail : résumé et courbe ne portent plus que sur eux.
 * La liste reste entière ; les cartes sélectionnées y remontent en tête (`selectedFirst`).
 */
export type LineSelection = {
  itemIds: string[];
  /** Alt+clic : début d'une plage de lignes (clé de ligne), terminée par le clic suivant. */
  anchor: string | null;
};

export const NO_SELECTION: LineSelection = { itemIds: [], anchor: null };

/** Ligne affichée du détail : une carte (tous ses achats) ou un achat d'une carte dépliée. */
export type DisplayRow = { key: string; itemIds: string[] };

/** Clic sur une ligne du tableau, avec la touche Alt. */
export type ClickInput = { rowKey: string; itemIds: string[]; alt: boolean };

/** Lignes affichées dans l'ordre (cartes, puis achats des cartes dépliées) : sert aux plages Alt+clic. */
export function displayRows(positions: InvestmentPosition[], expanded: ReadonlySet<string>): DisplayRow[] {
  return positions.flatMap((position) => {
    const row = { key: position.printingId, itemIds: position.lines.map((line) => line.itemId) };
    if (!expanded.has(position.printingId) || position.lines.length < 2) return [row];
    return [row, ...position.lines.map((line) => ({ key: line.itemId, itemIds: [line.itemId] }))];
  });
}

/** Achats des lignes affichées entre deux lignes (bornes comprises), dans l'ordre du tableau. */
export function rowRangeIds(rows: DisplayRow[], anchorKey: string, endKey: string, endItemIds: string[]) {
  const start = rows.findIndex((row) => row.key === anchorKey);
  const end = rows.findIndex((row) => row.key === endKey);
  if (start < 0 || end < 0) return endItemIds;
  return rows.slice(Math.min(start, end), Math.max(start, end) + 1).flatMap((row) => row.itemIds);
}

/** Cartes dont au moins un achat est sélectionné en tête, chaque groupe dans l'ordre du tri. */
export function selectedFirst(positions: InvestmentPosition[], selectedItemIds: ReadonlySet<string>) {
  if (selectedItemIds.size === 0) return positions;
  const isSelected = (position: InvestmentPosition) => position.lines.some((line) => selectedItemIds.has(line.itemId));
  return [...positions.filter(isSelected), ...positions.filter((position) => !isSelected(position))];
}

function addIds(current: string[], ids: string[]) {
  return [...new Set([...current, ...ids])];
}

/** Ajoute les achats d'une ligne à la sélection, ou les en retire s'ils y sont tous. */
function toggleIds(current: string[], ids: string[]) {
  return ids.every((id) => current.includes(id)) ? current.filter((id) => !ids.includes(id)) : addIds(current, ids);
}

/**
 * Clic dans le tableau (ordinateur) : ajoute la ligne à la sélection ou l'en retire (Ctrl+clic de même) ;
 * Alt+clic puis clic ou Alt+clic sur une autre ligne = toutes les lignes entre les deux.
 */
export function clickRow(selection: LineSelection, click: ClickInput, rows: DisplayRow[]): LineSelection {
  if (selection.anchor && selection.anchor !== click.rowKey) {
    return { itemIds: addIds(selection.itemIds, rowRangeIds(rows, selection.anchor, click.rowKey, click.itemIds)), anchor: null };
  }
  if (click.alt) return { itemIds: addIds(selection.itemIds, click.itemIds), anchor: click.rowKey };
  return { itemIds: toggleIds(selection.itemIds, click.itemIds), anchor: null };
}

/**
 * Sélection d'exemplaires du détail. Un exemplaire écarté par les filtres n'est plus sélectionné :
 * `selectedLines` ne garde que les lignes de `filtered`.
 */
export function useLineSelection(filtered: InvestmentLine[]) {
  const [selection, setSelection] = useState<LineSelection>(NO_SELECTION);
  const selectedLines = useMemo(() => {
    const wanted = new Set(selection.itemIds);
    return filtered.filter((line) => wanted.has(line.itemId));
  }, [filtered, selection.itemIds]);
  const selectedItemIds = useMemo(() => new Set(selectedLines.map((line) => line.itemId)), [selectedLines]);
  // Stables : utilisables dans les effets de l'écran.
  const select = useCallback((itemIds: string[]) => setSelection({ itemIds, anchor: null }), []);
  const clear = useCallback(() => setSelection(NO_SELECTION), []);

  return {
    selectedLines,
    selectedItemIds,
    /** Ligne choisie par Alt+clic, en attente de la fin de plage. */
    rangeAnchor: selection.anchor,
    /** Remplace la sélection (carte passée par l'URL). */
    select,
    clear,
    /** Clic dans le tableau ; `rows` : lignes affichées, pour les plages Alt+clic. */
    onRowClick(event: MouseEvent, rowKey: string, itemIds: string[], rows: DisplayRow[]) {
      const alt = event.altKey || event.getModifierState("Alt");
      if (alt || event.ctrlKey || event.metaKey || (selection.anchor && selection.anchor !== rowKey)) event.preventDefault();
      setSelection((current) => clickRow(current, { rowKey, itemIds, alt }, rows));
    },
    /** Toucher dans la liste du téléphone : coche ou décoche la ligne. */
    onRowToggle: (itemIds: string[]) => setSelection((current) => ({ itemIds: toggleIds(current.itemIds, itemIds), anchor: null })),
  };
}
