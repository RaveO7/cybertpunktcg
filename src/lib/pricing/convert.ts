// Conversion des montants avec les taux de la BCE et prix d'une impression dans une monnaie.
// Partagé client/serveur : fonctions pures, pas de Zod ici.
import type { CurrencyCode } from "@/lib/parse";

/** Taux de référence BCE d'un jour coté : unités de USD et de GBP pour 1 €. Liste triée par jour croissant. */
export type ExchangeRateDTO = { day: string; usd: number; gbp: number };

/** Prix connus d'une impression, dans la monnaie de chaque source. */
export type MarketPrices = { cardmarketEur: number | null; tcgplayerUsd: number | null };

export type DisplayPrice = { amount: number; currency: CurrencyCode; converted: boolean };

/**
 * Taux de `currency` pour 1 € le jour `day` (AAAA-MM-JJ) : celui du jour, sinon du dernier jour coté
 * avant (week-end, férié), sinon le plus ancien connu. Null sans aucun taux.
 */
export function rateOn(rates: readonly ExchangeRateDTO[], day: string, currency: CurrencyCode): number | null {
  if (currency === "EUR") return 1;
  if (rates.length === 0) return null;
  let low = 0;
  let high = rates.length - 1;
  let found = 0;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (rates[mid].day <= day) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  const entry = rates[found];
  return currency === "USD" ? entry.usd : entry.gbp;
}

/** Montant converti de `from` vers `to` au taux du jour `day` (en passant par l'€), null sans taux. */
export function convert(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: readonly ExchangeRateDTO[],
  day: string,
): number | null {
  if (from === to) return amount;
  const fromRate = rateOn(rates, day, from);
  const toRate = rateOn(rates, day, to);
  if (fromRate == null || toRate == null) return null;
  return (amount / fromRate) * toRate;
}

/**
 * Prix dans `currency` : la source de la monnaie (Cardmarket pour €, TCGplayer pour $ ; la £ n'en a
 * pas), sinon l'autre source convertie au taux du jour, marquée `converted`. Null sans aucun prix.
 */
export function priceIn(
  currency: CurrencyCode,
  prices: MarketPrices,
  rates: readonly ExchangeRateDTO[],
  day: string,
): DisplayPrice | null {
  const native = currency === "EUR" ? prices.cardmarketEur : currency === "USD" ? prices.tcgplayerUsd : null;
  if (native != null) return { amount: native, currency, converted: false };
  const cardmarket = { amount: prices.cardmarketEur, from: "EUR" as const };
  const tcgplayer = { amount: prices.tcgplayerUsd, from: "USD" as const };
  const fallbacks = currency === "EUR" ? [tcgplayer] : currency === "USD" ? [cardmarket] : [cardmarket, tcgplayer];
  const fallback = fallbacks.find((entry) => entry.amount != null);
  if (fallback?.amount == null) return null;
  const amount = convert(fallback.amount, fallback.from, currency, rates, day);
  return amount == null ? null : { amount, currency, converted: true };
}
