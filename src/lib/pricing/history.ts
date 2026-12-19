// Historique des prix dans une monnaie : relevés de la source de la monnaie (Cardmarket pour € et £,
// TCGplayer pour $), sinon ceux de l'autre source, chacun converti au taux de son jour.
import type { CurrencyCode } from "@/lib/parse";
import type { SnapshotRow } from "@/lib/price-history";
import { convert, type ExchangeRateDTO } from "./convert";

/**
 * Relevés d'une ou plusieurs impressions dans `currency`. Une impression qui a des relevés de la source
 * de la monnaie les garde ; l'autre source ne comble que les jours d'avant son premier relevé (historique
 * TCGplayer plus court) ou toute la période si elle n'en a aucun.
 */
export function snapshotRowsIn(
  currency: CurrencyCode,
  cardmarket: readonly SnapshotRow[],
  tcgplayer: readonly SnapshotRow[],
  rates: readonly ExchangeRateDTO[],
): SnapshotRow[] {
  const usd = currency === "USD";
  const native = { rows: usd ? tcgplayer : cardmarket, from: usd ? ("USD" as const) : ("EUR" as const) };
  const fallback = { rows: usd ? cardmarket : tcgplayer, from: usd ? ("EUR" as const) : ("USD" as const) };
  const firstNativeDay = new Map<string, string>();
  // Un relevé à 0 (ignoré par la courbe) ne compte pas comme premier jour coté.
  for (const row of native.rows) {
    if (!(row.amount > 0)) continue;
    const first = firstNativeDay.get(row.printingId);
    if (first == null || row.day < first) firstNativeDay.set(row.printingId, row.day);
  }
  const rows: SnapshotRow[] = [];
  const push = (row: SnapshotRow, from: CurrencyCode) => {
    const amount = convert(row.amount, from, currency, rates, row.day);
    if (amount != null) rows.push({ printingId: row.printingId, day: row.day, amount });
  };
  for (const row of native.rows) push(row, native.from);
  for (const row of fallback.rows) {
    const first = firstNativeDay.get(row.printingId);
    if (first == null || row.day < first) push(row, fallback.from);
  }
  return rows.sort((left, right) => left.day.localeCompare(right.day));
}
