"use client";

import { useFormatter, useTranslations } from "next-intl";

type Day = { day: string; views: number; visitors: number };

const BAR = 10;
const GAP = 2;
const HEIGHT = 80;

/** Histogramme des pages vues par jour (une barre par jour, détail au survol et pour les lecteurs d'écran). */
export function DailyBars({ days }: { days: Day[] }) {
  const t = useTranslations("adminStats.audience");
  const format = useFormatter();
  const max = Math.max(1, ...days.map((day) => day.views));
  const label = (day: Day) =>
    t("chartDay", { day: format.dateTime(new Date(`${day.day}T12:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" }), views: day.views, visitors: day.visitors });
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex justify-between text-xs text-muted">
        <span>{t("chart")}</span>
        <span className="font-mono">{format.number(max)}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${days.length * (BAR + GAP)} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="h-24 w-full border-b border-line"
        role="list"
        aria-label={t("chart")}
      >
        {days.map((day, index) => {
          const height = day.views === 0 ? 0 : Math.max(2, (day.views / max) * HEIGHT);
          return (
            <g key={day.day} role="listitem" aria-label={label(day)}>
              <title>{label(day)}</title>
              {/* Zone de survol sur toute la hauteur : le détail s'affiche même pour un jour à zéro. */}
              <rect x={index * (BAR + GAP)} y={0} width={BAR} height={HEIGHT} className="fill-transparent" />
              <rect x={index * (BAR + GAP)} y={HEIGHT - height} width={BAR} height={height} className="fill-cyan" />
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
