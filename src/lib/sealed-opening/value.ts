// Bilan d'une ouverture : coût du produit, valeur des cartes obtenues au prix du marché et écart, dans la
// monnaie d'affichage (coût converti au taux du jour de l'ouverture).
// Rien n'est estimé : une valeur inconnue reste null, et l'écart n'existe que si coût et valeur sont connus.

import { isCurrency, type CurrencyCode } from "@/lib/parse";
import { convert, type ExchangeRateDTO } from "@/lib/pricing/convert";

export type OpeningBalance = {
  /** Prix d'achat du produit, null = inconnu. */
  cost: number | null;
  /** Devise du coût, null sans coût. */
  currency: string | null;
  /** Valeur des cartes cotées ; null si aucune carte n'a de prix. */
  value: number | null;
  /** Exemplaires obtenus sans prix tendance (non comptés dans la valeur). */
  unpricedCopies: number;
  /** Valeur − coût, seulement si les deux sont connus dans la monnaie d'affichage. */
  gap: number | null;
};

export function openingBalance(
  opening: { unitCost: number | string | null; currency: string | null; cards: { printingId: string; quantity: number }[] },
  /** Prix d'un tirage dans la monnaie d'affichage (nombre ou texte décimal du catalogue), absent = non coté. */
  priceOf: (printingId: string) => number | string | null | undefined,
  /** Monnaie d'affichage, taux et jour de l'ouverture pour convertir le coût. */
  money: { currency: CurrencyCode; rates: readonly ExchangeRateDTO[]; day: string },
): OpeningBalance {
  const rawCost = opening.unitCost == null ? null : Number(opening.unitCost);
  const paid = rawCost != null && Number.isFinite(rawCost) ? rawCost : null;
  const paidCurrency = opening.currency || "EUR";
  // Sans taux pour convertir : le coût reste dans sa devise, sans écart.
  const converted = paid != null && isCurrency(paidCurrency) ? convert(paid, paidCurrency, money.currency, money.rates, money.day) : null;
  const cost = converted ?? paid;
  const currency = cost == null ? null : converted != null ? money.currency : paidCurrency;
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
  const gap = cost != null && currency === money.currency && value != null ? Math.round((value - cost) * 100) / 100 : null;
  return { cost, currency, value, unpricedCopies, gap };
}
