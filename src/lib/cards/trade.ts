import type { CollectionItemDTO, PrintingDTO } from "@/lib/types";

export type TradeCard = { printing: PrintingDTO; /** Exemplaires en trop chez celui qui donne. */ spare: number; wished: boolean };

function quantities(items: CollectionItemDTO[]) {
  const byPrinting = new Map<string, number>();
  for (const { printingId, quantity } of items) byPrinting.set(printingId, (byPrinting.get(printingId) ?? 0) + quantity);
  return byPrinting;
}

/**
 * Doubles de `giver` utiles à `receiver` : cartes qu'il n'a dans aucune version, ou impressions de ses souhaits
 * qu'il n'a pas. Souhaits d'abord, puis nom d'extension et numéro.
 */
function spareFor(giver: CollectionItemDTO[], receiver: CollectionItemDTO[], printings: PrintingDTO[], wishes: ReadonlySet<string>): TradeCard[] {
  const given = quantities(giver);
  const owned = quantities(receiver);
  const ownedCards = new Set(printings.filter(({ id }) => (owned.get(id) ?? 0) > 0).map(({ cardId }) => cardId));
  return printings
    .flatMap((printing): TradeCard[] => {
      const spare = (given.get(printing.id) ?? 0) - 1;
      if (spare < 1) return [];
      const wished = wishes.has(printing.id) && !owned.has(printing.id);
      return wished || !ownedCards.has(printing.cardId) ? [{ printing, spare, wished }] : [];
    })
    .sort(
      (a, b) =>
        Number(b.wished) - Number(a.wished) ||
        a.printing.setName.localeCompare(b.printing.setName) ||
        a.printing.collectorNumber.localeCompare(b.printing.collectorNumber, undefined, { numeric: true }),
    );
}

/** Échanges possibles entre le classeur consulté et la collection du visiteur ; null si c'est son propre classeur. */
export function possibleTrades({
  mine,
  theirs,
  printings,
  wishes,
}: {
  mine: CollectionItemDTO[];
  theirs: CollectionItemDTO[];
  printings: PrintingDTO[];
  /** Impressions souhaitées par le visiteur ; celles du propriétaire ne sont jamais partagées. */
  wishes: ReadonlySet<string>;
}): { forMe: TradeCard[]; forThem: TradeCard[] } | null {
  const myLines = new Set(mine.map(({ id }) => id));
  if (theirs.some(({ id }) => myLines.has(id))) return null;
  return { forMe: spareFor(theirs, mine, printings, wishes), forThem: spareFor(mine, theirs, printings, new Set()) };
}
