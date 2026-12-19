// Cartes manquantes d'un deck mises en forme pour CardNexus : éléments du lien panier et liste texte du repli.
import type { ShortfallLine } from "./deck-rules";
import type { PrintingDTO } from "./types";

export type CardnexusOrder = {
  items: { cardmarketProductId: number | null; quantity: number }[];
  /** Une ligne « quantité nom anglais » par carte : format de l'import texte du Cart Wizard. */
  text: string;
};

/**
 * Une carte manquante dans le deck et dans le sideboard n'est listée qu'une fois.
 * Produit acheté : celui du tirage le moins cher, sinon d'un tirage de la carte relié à Cardmarket.
 */
export function cardnexusOrder(lines: ShortfallLine[], printingsByCard: Map<string, PrintingDTO[]>): CardnexusOrder {
  const byCard = new Map<string, { line: ShortfallLine; quantity: number }>();
  for (const line of lines) {
    if (line.missing <= 0) continue;
    const entry = byCard.get(line.card.id);
    if (entry) entry.quantity += line.missing;
    else byCard.set(line.card.id, { line, quantity: line.missing });
  }
  const entries = [...byCard.values()];
  return {
    items: entries.map(({ line, quantity }) => {
      const printings = printingsByCard.get(line.card.id) ?? [];
      const cheapest = printings.find((printing) => printing.id === line.cheapestPrintingId);
      const linked = cheapest?.cardmarketProductId != null ? cheapest : printings.find((printing) => printing.cardmarketProductId != null);
      return { cardmarketProductId: linked?.cardmarketProductId ?? null, quantity };
    }),
    text: entries.map(({ line, quantity }) => `${quantity} ${line.card.canonicalName}`).join("\n"),
  };
}
