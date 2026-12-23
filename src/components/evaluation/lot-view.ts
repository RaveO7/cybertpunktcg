import { matchesSearch } from "@/lib/cards/search";
import { sortPrintings } from "@/lib/cards/sort";
import type { CardDTO, CatalogDTO, Ownership, PrintingDTO, SortKey } from "@/lib/types";

/** Tri de la liste, recherche par nom ou numéro, et cartes absentes de la collection seulement. */
export type LotView = { sort: SortKey; query: string; onlyNotOwned: boolean };

/** Les cartes les plus chères d'abord : ce sont elles qui font le prix du lot. */
export const DEFAULT_LOT_VIEW: LotView = { sort: "price-desc", query: "", onlyNotOwned: false };

/** Un numéro ou un nom se lit dans l'ordre croissant, même choisi après un tri par prix décroissant. */
export function lotSort(current: SortKey, chosen: SortKey): SortKey {
  if (chosen === "number-desc" && current !== "number-asc") return "number-asc";
  if (chosen === "name-desc" && current !== "name-asc") return "name-asc";
  return chosen;
}

/** Cartes du lot à afficher, dans l'ordre choisi ; les exemplaires d'un même tirage se suivent. */
export function viewLot<T extends { printing: PrintingDTO }>(
  entries: T[],
  { sort, query, onlyNotOwned }: LotView,
  { sets }: Pick<CatalogDTO, "sets">,
  cardsById: Map<string, CardDTO>,
  owned: Map<string, Ownership>,
): T[] {
  const shown = entries.filter(({ printing }) => {
    if (onlyNotOwned && owned.has(printing.id)) return false;
    const card = cardsById.get(printing.cardId);
    return card !== undefined && matchesSearch(card, printing, query);
  });
  const printings = [...new Set(shown.map(({ printing }) => printing))];
  const sorted = sortPrintings(printings, cardsById, owned, new Map(sets.map((set) => [set.code, set])), sort);
  const position = new Map(sorted.map(({ id }, i) => [id, i]));
  return shown.sort((a, b) => position.get(a.printing.id)! - position.get(b.printing.id)!);
}
