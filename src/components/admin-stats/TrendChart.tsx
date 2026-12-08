"use client";

// Courbe par jour de /admin/statistiques : onglets des indicateurs (total et variation), courbe de l'indicateur
// choisi, détail d'un jour au survol, au toucher (épinglé) ou au clavier (flèches).

import { useId, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { chartTicks } from "@/lib/admin-stats/chart-scale";
import type { Trend } from "@/lib/admin-stats/period";
import { ChangeBadge } from "./StatParts";

export type Metric = { key: string; label: string; trend: Trend; values: number[] };

type Focus = { index: number; pinned: boolean } | null;

export function TrendChart({ days, metrics }: { days: string[]; metrics: Metric[] }) {
  const t = useTranslations("adminStats");
  const format = useFormatter();
  const gradientId = `chart-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [activeKey, setActiveKey] = useState(metrics[0].key);
  const [focus, setFocus] = useState<Focus>(null);
  const active = metrics.find((metric) => metric.key === activeKey) ?? metrics[0];

  const ticks = chartTicks(Math.max(0, ...active.values));
  const top = ticks.at(-1) ?? 1;
  const last = Math.max(1, days.length - 1);
  const x = (index: number) => (index / last) * 100;
  const y = (value: number) => 100 - (value / top) * 100;
  const line = active.values.map((value, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(value)}`).join(" ");
  const area = `${line} L100,100 L0,100 Z`;

  const dayLabel = (day: string, long = false) =>
    format.dateTime(new Date(`${day}T12:00:00Z`), long ? { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" });
  const dayDetail = (index: number) =>
    `${dayLabel(days[index], true)} — ${metrics.map((metric) => `${metric.label} : ${format.number(metric.values[index])}`).join(", ")}`;

  function indexAt(event: MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.min(last, Math.max(0, Math.round(((event.clientX - box.left) / box.width) * last)));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (event.key === "Escape") setFocus(null);
    if (step === 0) return;
    event.preventDefault();
    setFocus((current) => ({ index: Math.min(last, Math.max(0, (current?.index ?? last + (step > 0 ? -1 : 1)) + step)), pinned: true }));
  }

  const index = focus?.index ?? null;
  const left = index === null ? 0 : x(index);
  // Bulle collée au bord près des extrémités, centrée ailleurs : jamais coupée par le cadre.
  const bubbleAlign = left < 20 ? "translate-x-0" : left > 80 ? "-translate-x-full" : "-translate-x-1/2";

  return (
    <div className="flex min-w-0 flex-col border border-line">
      <div role="tablist" aria-label={t("chartMetrics")} className="grid border-b border-line" style={{ gridTemplateColumns: `repeat(${metrics.length}, minmax(0, 1fr))` }}>
        {metrics.map((metric) => {
          const selected = metric.key === active.key;
          return (
            <button
              key={metric.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveKey(metric.key)}
              className={`-mb-px flex min-w-0 flex-col items-start gap-1 border-b-2 px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan ${selected ? "border-cyan bg-panel-2" : "border-transparent hover:bg-panel-2/60"}`}
            >
              <span className={`text-xs ${selected ? "text-foreground" : "text-muted"}`}>{metric.label}</span>
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-2xl text-foreground sm:text-3xl">{format.number(metric.trend.current)}</span>
                <ChangeBadge trend={metric.trend} />
              </span>
            </button>
          );
        })}
      </div>

      <figure className="flex flex-col gap-2 px-3 pb-3 pt-4 sm:px-4">
        <figcaption className="sr-only">{active.label}</figcaption>
        <div className="flex h-48 gap-2 sm:h-56">
          {/* Graduations : texte HTML (pas dans le SVG étiré, qui déformerait les lettres). */}
          <div aria-hidden className="relative w-8 shrink-0 font-mono text-[10px] text-muted">
            {ticks.map((tick) => (
              <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${y(tick)}%` }}>
                {format.number(tick, { notation: "compact" })}
              </span>
            ))}
          </div>
          <div
            // Curseur ARIA : le jour choisi se déplace aux flèches, et se pose au doigt ou à la souris.
            role="slider"
            tabIndex={0}
            aria-label={t("chartHint")}
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={index ?? last}
            aria-valuetext={dayDetail(index ?? last)}
            className="relative min-w-0 flex-1 cursor-crosshair touch-pan-y focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan"
            onPointerMove={(event) => {
              const next = indexAt(event);
              setFocus((current) => (current?.pinned ? current : { index: next, pinned: false }));
            }}
            onPointerLeave={() => setFocus((current) => (current?.pinned ? current : null))}
            onPointerUp={(event) => {
              const next = indexAt(event);
              setFocus((current) => (current?.pinned && current.index === next ? null : { index: next, pinned: true }));
            }}
            onKeyDown={onKeyDown}
            onBlur={() => setFocus(null)}
          >
            {ticks.map((tick) => (
              <span key={tick} aria-hidden className={`absolute inset-x-0 border-t ${tick === 0 ? "border-line" : "border-dashed border-line/60"}`} style={{ top: `${y(tick)}%` }} />
            ))}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible text-cyan" aria-hidden>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={area} fill={`url(#${gradientId})`} />
              <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
            {index !== null ? (
              <>
                <span aria-hidden className="absolute inset-y-0 w-px bg-foreground/40" style={{ left: `${left}%` }} />
                <span
                  aria-hidden
                  className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-cyan"
                  style={{ left: `${left}%`, top: `${y(active.values[index])}%` }}
                />
                <div className={`pointer-events-none absolute top-0 z-10 min-w-36 border border-line bg-background/95 px-3 py-2 text-xs shadow-lg ${bubbleAlign}`} style={{ left: `${left}%` }}>
                  <p className="mb-1.5 text-muted">{dayLabel(days[index], true)}</p>
                  <ul className="flex flex-col gap-1">
                    {metrics.map((metric) => (
                      <li key={metric.key} className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5">
                          <span aria-hidden className={`size-2 rounded-full ${metric.key === active.key ? "bg-cyan" : "bg-muted"}`} />
                          <span className={metric.key === active.key ? "text-foreground" : "text-muted"}>{metric.label}</span>
                        </span>
                        <span className="font-mono text-foreground">{format.number(metric.values[index])}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            ) : null}
          </div>
        </div>
        <div aria-hidden className="flex justify-between pl-10 font-mono text-[10px] text-muted">
          <span>{dayLabel(days[0])}</span>
          <span>{dayLabel(days[Math.floor(days.length / 2)])}</span>
          <span>{dayLabel(days[days.length - 1])}</span>
        </div>
        <ul className="sr-only">
          {days.map((day, dayIndex) => (
            <li key={day}>{dayDetail(dayIndex)}</li>
          ))}
        </ul>
      </figure>
    </div>
  );
}
