import { COLOR_ORDER, TYPE_ORDER } from "@/lib/reference-data";
import type { DeckLine } from "@/lib/deck-rules";
import type { CardDTO } from "@/lib/types";

/** Vue d'un deck (hors modification) : cartes regroupées par type, couleur ou coût, et filtrées. */
export type DeckGroupBy = "type" | "color" | "cost";
export const DECK_GROUP_BY: readonly DeckGroupBy[] = ["type", "color", "cost"];

/** Valeurs cochées par critère : OU dans un même critère, ET entre critères. Vide = pas de filtre. */
export type DeckFilter = { colors: string[]; costs: number[]; types: string[] };
export const EMPTY_DECK_FILTER: DeckFilter = { colors: [], costs: [], types: [] };

/** Colonne de la courbe de coût : 0 à 6, puis 7 pour « 7 et plus ». */
export const COST_BUCKETS = [0, 1, 2, 3, 4, 5, 6, 7] as const;
export function costBucket(cost: number) {
  return Math.min(Math.max(cost, 0), 7);
}

export function isDeckFilterEmpty(filter: DeckFilter) {
  return filter.colors.length === 0 && filter.costs.length === 0 && filter.types.length === 0;
}

export function matchesDeckFilter(card: CardDTO, filter: DeckFilter) {
  if (filter.colors.length > 0 && !filter.colors.includes(card.color ?? "")) return false;
  if (filter.costs.length > 0 && (card.cost == null || !filter.costs.includes(costBucket(card.cost)))) return false;
  if (filter.types.length > 0 && !filter.types.includes(card.cardType ?? "")) return false;
  return true;
}

export function toggleValue<T>(list: T[], value: T) {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

/** Couleurs présentes dans les cartes, dans l'ordre du jeu. */
export function deckColors(lines: DeckLine[]) {
  const present = new Set(lines.map((line) => line.card.color).filter((color) => color != null));
  return COLOR_ORDER.filter((color) => present.has(color));
}

/** Groupe d'affichage : `value` est le type, la couleur ou la colonne de coût ; null = « Autres ». */
export type DeckGroup = { key: string; value: string | number | null; lines: DeckLine[] };

/** Regroupe les cartes du deck principal (Legends et sideboard sont affichés à part). */
export function groupDeckLines(lines: DeckLine[], by: DeckGroupBy): DeckGroup[] {
  const groupOf = (card: CardDTO): string | number | null => {
    if (by === "cost") return card.cost == null ? null : costBucket(card.cost);
    const value = by === "color" ? card.color : card.cardType;
    const known: readonly string[] = by === "color" ? COLOR_ORDER : TYPE_ORDER;
    return value != null && known.includes(value) ? value : null;
  };
  const order: (string | number)[] = by === "cost" ? [...COST_BUCKETS] : by === "color" ? [...COLOR_ORDER] : TYPE_ORDER.filter((type) => type !== "Legend");
  return [...order, null]
    .map((value) => ({ key: String(value ?? "other"), value, lines: lines.filter((line) => groupOf(line.card) === value) }))
    .filter((group) => group.lines.length > 0);
}
