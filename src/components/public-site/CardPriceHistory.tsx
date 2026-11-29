// Évolution du prix d'une carte sur sa fiche publique : courbe SVG rendue au serveur (aucun JS) et
// résumé chiffré en texte.

import { getFormatter, getTranslations } from "next-intl/server";
import type { PriceTrend } from "@/lib/price-history";
import type { Locale } from "@/i18n/config";

const WIDTH = 600;
const HEIGHT = 140;
const PADDING = 6;
const DAY_MS = 24 * 60 * 60_000;

function dayTime(day: string) {
  return new Date(`${day}T00:00:00.000Z`).getTime();
}

function daysBetween(from: string, to: string) {
  return Math.round((dayTime(to) - dayTime(from)) / DAY_MS);
}

/** Tracé de la courbe : x selon la date, y selon le prix (min et max de la période aux bords). */
function linePoints(trend: PriceTrend) {
  const first = dayTime(trend.points[0].day);
  const span = Math.max(dayTime(trend.last.day) - first, 1);
  const range = Math.max(trend.high.amount - trend.low.amount, 0.01);
  return trend.points
    .map((point) => {
      const x = PADDING + ((dayTime(point.day) - first) / span) * (WIDTH - 2 * PADDING);
      const y = HEIGHT - PADDING - ((point.amount - trend.low.amount) / range) * (HEIGHT - 2 * PADDING);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export async function CardPriceHistory({
  locale,
  name,
  trend,
  printing,
}: {
  locale: Locale;
  name: string;
  trend: PriceTrend;
  printing: { setName: string; collectorNumber: string } | null;
}) {
  const [t, format] = await Promise.all([getTranslations({ locale, namespace: "card" }), getFormatter({ locale })]);
  const euros = (value: number) => format.number(value, { style: "currency", currency: "EUR" });
  const date = (day: string) => format.dateTime(new Date(dayTime(day)), { dateStyle: "long", timeZone: "UTC" });
  const first = trend.points[0];

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-lg uppercase tracking-wide text-yellow">{t("history")}</h2>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-auto w-full max-w-3xl border border-line text-cyan"
        role="img"
        aria-label={t("historyChart", { name, from: date(first.day), to: date(trend.last.day) })}
      >
        <polyline points={linePoints(trend)} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex max-w-3xl flex-col gap-1 text-sm text-muted">
        {printing ? <p>{t("historyPrinting", { set: printing.setName, number: printing.collectorNumber })}</p> : null}
        {trend.reference && trend.changePercent !== null ? (
          <p>
            {t("historyChange", {
              days: daysBetween(trend.reference.day, trend.last.day),
              from: euros(trend.reference.amount),
              to: euros(trend.last.amount),
              change: format.number(trend.changePercent / 100, { style: "percent", signDisplay: "exceptZero" }),
            })}
          </p>
        ) : null}
        <p>
          {t("historyRange", {
            days: daysBetween(first.day, trend.last.day),
            low: euros(trend.low.amount),
            lowDate: date(trend.low.day),
            high: euros(trend.high.amount),
            highDate: date(trend.high.day),
          })}
        </p>
      </div>
    </section>
  );
}
