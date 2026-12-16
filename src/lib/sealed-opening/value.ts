// Bilan d'une ouverture : coût du produit, valeur des cartes obtenues au prix tendance (EUR) et écart.
// Rien n'est estimé : une valeur inconnue reste null, et l'écart n'existe que si coût et valeur sont connus.

export type OpeningBalance = {
  /** Prix d'achat du produit, null = inconnu. */
  cost: number | null;
  /** Devise du coût, null sans coût. */
  currency: string | null;
  /** Valeur des cartes cotées ; null si aucune carte n'a de prix. */
  value: number | null;
  /** Exemplaires obtenus sans prix tendance (non comptés dans la valeur). */
  unpricedCopies: number;
  /** Valeur − coût, seulement si les deux sont connus en EUR. */
  gap: number | null;
};

export function openingBalance(
  opening: { unitCost: number | string | null; currency: string | null; cards: { printingId: string; quantity: number }[] },
  /** Prix tendance d'un tirage (nombre ou texte décimal du catalogue), absent = non coté. */
  priceOf: (printingId: string) => number | string | null | undefined,
): OpeningBalance {
  const rawCost = opening.unitCost == null ? null : Number(opening.unitCost);
  const cost = rawCost != null && Number.isFinite(rawCost) ? rawCost : null;
  const currency = cost == null ? null : opening.currency || "EUR";
  let total = 0;
  let priced = false;
  let unpricedCopies = 0;
  for (const card of opening.cards) {
    const raw = priceOf(card.printingId);
    const price = raw == null || raw === "" ? Number.NaN : Number(raw);
    if (!Number.isFinite(price) || price <= 0) {
      unpricedCopies += card.quantity;
      continue;
    }
    total += price * card.quantity;
    priced = true;
  }
  const value = priced ? Math.round(total * 100) / 100 : null;
  const gap = cost != null && currency === "EUR" && value != null ? Math.round((value - cost) * 100) / 100 : null;
  return { cost, currency, value, unpricedCopies, gap };
}
