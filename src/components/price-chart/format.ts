import type { CurrencyCode } from "@/lib/parse";

export function formatDay(day: string, localeTag: string, withYear = false) {
  const date = new Date(`${day}T00:00:00.000Z`);
  return new Intl.DateTimeFormat(localeTag, {
    day: "2-digit",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  }).format(date);
}

export function formatDayRange(from: string, to: string, localeTag: string) {
  return `${formatDay(from, localeTag, true)} – ${formatDay(to, localeTag, true)}`;
}

export function formatPct(value: number, localeTag: string) {
  return new Intl.NumberFormat(localeTag, {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(value);
}

export const AXIS_FONT_SIZE = { compact: 10, full: 11 } as const;

const AXIS_SYMBOLS: Record<CurrencyCode, string> = { EUR: "€", USD: "$", GBP: "£" };

/** Libellé court d'axe : symbole après le montant pour l'euro, devant pour le dollar et la livre. */
export function formatAxisMoney(value: number, currency: CurrencyCode) {
  const amount =
    value >= 1000 ? `${Math.round(value / 100) / 10}k` : value >= 100 ? `${Math.round(value)}` : value.toFixed(value < 10 ? 2 : 1);
  const symbol = AXIS_SYMBOLS[currency];
  return currency === "EUR" ? `${amount} ${symbol}` : `${symbol}${amount}`;
}
