/**
 * Exemplaires possédés. `fromDay` : date d'achat (« AAAA-MM-JJ »), les exemplaires ne comptent qu'à partir
 * de ce jour (absente = possédés depuis toujours). `cost` : prix d'achat unitaire en EUR (absent = inconnu).
 * `untilDay` : dernier jour de détention (produit scellé ouvert le lendemain) ; ensuite sa valeur ne compte
 * plus, mais son prix d'achat reste dans l'investi : l'argent a bien été dépensé.
 */
export type OwnedQuantity = {
  printingId: string;
  quantity: number;
  fromDay?: string | null;
  untilDay?: string | null;
  cost?: number | null;
};

export type SnapshotRow = {
  printingId: string;
  day: string;
  amount: number;
};

export type PortfolioHistoryPoint = {
  day: string;
  marketTotal: number;
  pricedCopies: number;
  /** Prix d'achat cumulé (EUR) des exemplaires possédés ce jour-là ; absent sans aucun prix d'achat. */
  invested?: number;
  /** Valeur marché moins prix d'achat, sur les exemplaires qui ont les deux ; null = aucun. */
  profit?: number | null;
};

/** Jour UTC à minuit. */
export function utcDay(value: Date | string = new Date()) {
  const date =
    value instanceof Date
      ? new Date(value.getTime())
      : new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value);
  if (Number.isNaN(date.getTime())) throw new Error("Date de snapshot invalide.");
  // « 2026-02-30 » serait reporté au 2 mars : une date calendaire impossible est refusée.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && date.toISOString().slice(0, 10) !== value) {
    throw new Error("Date de snapshot invalide.");
  }
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function utcDayKey(value: Date | string = new Date()) {
  return utcDay(value).toISOString().slice(0, 10);
}

export function shiftUtcDay(value: Date | string, days: number) {
  const base = utcDay(value);
  base.setUTCDate(base.getUTCDate() + days);
  return base;
}

export type PortfolioHistoryOptions = {
  /**
   * Valeur marché des exemplaires comptée aussi avant leur date d'achat (courbe de cartes précises :
   * tout leur historique de prix). L'investi et le P&L, eux, ne comptent qu'à partir de l'achat.
   */
  valueBeforePurchase?: boolean;
};

/**
 * Construit la courbe de valeur marché d'un portefeuille.
 * Pour chaque jour, on reprend le dernier prix connu (<= jour) de chaque printing possédé.
 */
export function buildPortfolioHistory(
  owned: OwnedQuantity[],
  snapshots: SnapshotRow[],
  options: PortfolioHistoryOptions = {},
): PortfolioHistoryPoint[] {
  return extendPortfolioHistory(owned, new Map(), snapshots, options).points;
}

/**
 * Prolonge une courbe : `lastPrice` contient les derniers prix connus avant les
 * `snapshots` fournis (tous postérieurs). Renvoie les nouveaux points et les prix
 * connus à la fin, pour reprendre plus tard sans relire l'historique.
 */
export function extendPortfolioHistory(
  owned: OwnedQuantity[],
  startPrices: ReadonlyMap<string, number>,
  snapshots: SnapshotRow[],
  options: PortfolioHistoryOptions = {},
): { points: PortfolioHistoryPoint[]; lastPrice: Map<string, number> } {
  const rows = owned.filter((row) => row.quantity > 0);
  const printingIds = new Set(rows.map((row) => row.printingId));
  // Investi et P&L ne sont ajoutés aux points que si au moins un exemplaire a un prix d'achat.
  const withCosts = rows.some((row) => row.cost != null && Number.isFinite(row.cost));
  const lastPrice = new Map(startPrices);
  if (rows.length === 0) return { points: [], lastPrice };

  const byDay = new Map<string, { printingId: string; amount: number }[]>();
  for (const snapshot of snapshots) {
    if (!printingIds.has(snapshot.printingId)) continue;
    if (!Number.isFinite(snapshot.amount) || snapshot.amount <= 0) continue;
    const list = byDay.get(snapshot.day) ?? [];
    list.push({ printingId: snapshot.printingId, amount: snapshot.amount });
    byDay.set(snapshot.day, list);
  }
  const days = [...byDay.keys()].sort();

  const points: PortfolioHistoryPoint[] = [];
  for (const day of days) {
    for (const row of byDay.get(day) ?? []) lastPrice.set(row.printingId, row.amount);
    let marketTotal = 0;
    let pricedCopies = 0;
    let invested = 0;
    let profit = 0;
    let hasProfit = false;
    for (const row of rows) {
      // Pas encore acheté ce jour-là : ni investi ni P&L, et sa valeur ne compte qu'avec `valueBeforePurchase`.
      const bought = row.fromDay == null || row.fromDay <= day;
      if (!bought && !options.valueBeforePurchase) continue;
      const cost = bought && row.cost != null && Number.isFinite(row.cost) ? row.cost * row.quantity : null;
      if (cost != null) invested += cost;
      // Ouvert : n'a plus de valeur propre ni de P&L (les cartes obtenues prennent le relais).
      if (row.untilDay != null && row.untilDay < day) continue;
      const amount = lastPrice.get(row.printingId);
      if (amount == null) continue;
      marketTotal += amount * row.quantity;
      pricedCopies += row.quantity;
      if (cost != null) {
        profit += amount * row.quantity - cost;
        hasProfit = true;
      }
    }
    if (pricedCopies === 0) continue;
    // Investi présent sur tous les points (0 avant le premier achat) : la ligne « Investi » couvre toute la courbe.
    points.push({
      day,
      marketTotal: round2(marketTotal),
      pricedCopies,
      ...(withCosts ? { invested: round2(invested), profit: hasProfit ? round2(profit) : null } : {}),
    });
  }
  return { points, lastPrice };
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

export function buildPrintingHistory(snapshots: SnapshotRow[]): { day: string; amount: number }[] {
  const byDay = new Map<string, number>();
  for (const snapshot of snapshots) {
    if (!Number.isFinite(snapshot.amount) || snapshot.amount <= 0) continue;
    byDay.set(snapshot.day, snapshot.amount);
  }
  return [...byDay.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([day, amount]) => ({ day, amount: Math.round(amount * 100) / 100 }));
}

export type PricePoint = { day: string; amount: number };

/** Écart au dernier prix au-delà duquel un relevé est jugé aberrant. */
const OUTLIER_FACTOR = 10;

/** Résumé public de l'historique d'une impression : dernier prix, évolution sur `changeDays`, extrêmes sur `rangeDays`. */
export type PriceTrend = {
  /** Points des `rangeDays` derniers jours (courbe). */
  points: PricePoint[];
  last: PricePoint;
  /** Premier relevé des `changeDays` derniers jours, null s'il n'y en a pas d'autre que le dernier. */
  reference: PricePoint | null;
  /** Évolution en % depuis `reference`, arrondie à l'unité. */
  changePercent: number | null;
  low: PricePoint;
  high: PricePoint;
};

/**
 * Tendance d'une impression à partir de son historique trié (`buildPrintingHistory`). Les périodes partent
 * du dernier relevé, pas d'aujourd'hui : une page prérendue reste cohérente avec ses chiffres. Null sans
 * au moins deux relevés.
 * Un relevé plus de OUTLIER_FACTOR fois au-dessus ou en dessous du dernier est écarté : sur une carte rare,
 * la tendance Cardmarket suit parfois une seule annonce absurde (100 000 € pour une carte cotée 3 899 €).
 */
export function priceTrend(allHistory: PricePoint[], changeDays = 30, rangeDays = 90): PriceTrend | null {
  const latest = allHistory.at(-1);
  if (!latest) return null;
  const history = allHistory.filter((point) => point.amount <= latest.amount * OUTLIER_FACTOR && point.amount * OUTLIER_FACTOR >= latest.amount);
  if (history.length < 2) return null;
  const last = latest;
  const since = (days: number) => utcDayKey(shiftUtcDay(last.day, -days));
  const points = history.filter((point) => point.day >= since(rangeDays));
  const window = history.filter((point) => point.day >= since(changeDays));
  const reference = window.length >= 2 ? window[0] : null;
  const low = points.reduce((min, point) => (point.amount < min.amount ? point : min));
  const high = points.reduce((max, point) => (point.amount > max.amount ? point : max));
  return {
    points,
    last,
    reference,
    changePercent: reference ? Math.round(((last.amount - reference.amount) / reference.amount) * 100) : null,
    low,
    high,
  };
}
