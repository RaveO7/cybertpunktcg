// Catalogue exprimé dans la monnaie d'affichage : les écrans (tri, totaux, decks, tableau de bord,
// investissement) lisent `marketPrice` sans savoir de quelle source ni de quelle monnaie il vient.
// Partagé client/serveur : fonctions pures.
import type { CurrencyCode } from "@/lib/parse";
import type { CatalogDTO, PriceGuideDTO, PrintingDTO } from "@/lib/types";
import { convert, priceIn, type ExchangeRateDTO } from "./convert";

function amountOf(value: string | null | undefined) {
  if (value == null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

const toText = (amount: number | null) => (amount == null ? null : amount.toFixed(2));

function convertGuide(guide: PriceGuideDTO, currency: CurrencyCode, rates: readonly ExchangeRateDTO[], day: string): PriceGuideDTO {
  const converted: PriceGuideDTO = {};
  for (const [kind, value] of Object.entries(guide) as [keyof PriceGuideDTO, string | undefined][]) {
    const amount = amountOf(value);
    const next = amount == null ? null : convert(amount, "EUR", currency, rates, day);
    if (next != null) converted[kind] = next.toFixed(2);
  }
  return converted;
}

/** Une impression dans `currency` : prix et prix précédent de la règle de prix, guide Cardmarket converti. */
export function toDisplayPrinting(
  printing: PrintingDTO,
  currency: CurrencyCode,
  rates: readonly ExchangeRateDTO[],
  day: string,
): PrintingDTO {
  const cardmarketEur = amountOf(printing.marketPrice);
  const tcgplayerUsd = amountOf(printing.tcgplayerPrice);
  const shown = priceIn(currency, { cardmarketEur, tcgplayerUsd }, rates, day);
  // La £ n'a pas de source : Cardmarket converti, sinon TCGplayer converti (même ordre que `priceIn`).
  const fromCardmarket =
    shown != null && (currency === "EUR" ? !shown.converted : currency === "USD" ? shown.converted : cardmarketEur != null);
  // Prix précédent de la même source, converti au même taux : la flèche suit le marché, pas le change.
  const previousRaw = amountOf(fromCardmarket ? printing.previousMarketPrice : printing.previousTcgplayerPrice);
  const previous =
    shown == null || previousRaw == null ? null : convert(previousRaw, fromCardmarket ? "EUR" : "USD", currency, rates, day);
  const { priceGuide, ...rest } = printing;
  const guide = priceGuide && currency !== "EUR" ? convertGuide(priceGuide, currency, rates, day) : priceGuide;
  return {
    ...rest,
    marketPrice: toText(shown?.amount ?? null),
    previousMarketPrice: toText(previous),
    priceConverted: shown?.converted ?? false,
    priceSource: shown == null ? null : fromCardmarket ? "cardmarket" : "tcgplayer",
    cardmarketPrice: printing.marketPrice,
    previousCardmarketPrice: printing.previousMarketPrice,
    ...(guide ? { priceGuide: guide } : {}),
  };
}

export function toDisplayCatalog(catalog: CatalogDTO, currency: CurrencyCode, day: string): CatalogDTO {
  const rates = catalog.exchangeRates ?? [];
  return { ...catalog, printings: catalog.printings.map((printing) => toDisplayPrinting(printing, currency, rates, day)) };
}
