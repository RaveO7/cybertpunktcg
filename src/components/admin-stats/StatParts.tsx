// Briques des blocs de /admin/statistiques : panneau titré, chiffre avec variation, classement cliquable.

import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { variation, type Trend } from "@/lib/admin-stats/period";

export function StatBlock({ id, title, hint, actions, children }: { id: string; title: string; hint?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col border border-line bg-panel" aria-labelledby={id}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-4 py-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={id} className="text-base font-semibold text-foreground">
            {title}
          </h2>
          {hint ? <p className="text-xs text-muted">{hint}</p> : null}
        </div>
        {actions}
      </div>
      <div className="flex min-w-0 flex-col gap-5 p-4">{children}</div>
    </section>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">{children}</dl>;
}

const signed = (value: number) => (value > 0 ? `+${value}` : String(value));

/** Variation par rapport à la période précédente, en pastille verte (hausse) ou rouge (baisse). */
export function ChangeBadge({ trend }: { trend: Trend }) {
  const t = useTranslations("adminStats");
  const change = variation(trend);
  const tone = change === null || change === 0 ? "bg-panel-2 text-muted" : change > 0 ? "bg-gain/15 text-gain" : "bg-danger/15 text-danger";
  return (
    <span className={`inline-flex rounded-sm px-1.5 py-0.5 font-mono text-[11px] leading-none ${tone}`} title={t("vsPrevious", { change: change === null ? "none" : signed(change) })}>
      {change === null ? "—" : `${signed(change)} %`}
    </span>
  );
}

/** Chiffre clé ; avec `trend`, la valeur est celle de la période et la variation est affichée à côté. */
export function StatTile({ label, value, trend, hint }: { label: string; value?: number; trend?: Trend; hint?: string }) {
  const format = useFormatter();
  return (
    <div className="flex min-w-0 flex-col gap-1 border border-line px-3 py-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-2xl text-foreground">{format.number(trend ? trend.current : (value ?? 0))}</span>
        {trend ? <ChangeBadge trend={trend} /> : null}
      </dd>
      {hint ? <dd className="text-[11px] leading-snug text-muted">{hint}</dd> : null}
    </div>
  );
}

type Row = { key: string; count: number };

/**
 * Classement avec une barre proportionnelle au premier et la part du total au survol. Avec `onSelect`, chaque
 * ligne est un bouton (filtre) ; `selected` marque la valeur filtrée.
 */
export function RankList({
  title,
  rows,
  label = (key) => key,
  onSelect,
  selected,
}: {
  title?: string;
  rows: Row[];
  label?: (key: string) => string;
  onSelect?: (key: string) => void;
  selected?: string;
}) {
  const t = useTranslations("adminStats");
  const format = useFormatter();
  const max = Math.max(1, ...rows.map((row) => row.count));
  const total = Math.max(1, rows.reduce((sum, row) => sum + row.count, 0));
  const content = (row: Row) => (
    <>
      <span aria-hidden className={`absolute inset-y-0 left-0 ${row.key === selected ? "bg-cyan/25" : "bg-cyan/10"}`} style={{ width: `${(row.count / max) * 100}%` }} />
      <span className="relative min-w-0 break-words text-left">{label(row.key)}</span>
      <span className="relative flex shrink-0 items-baseline gap-2 font-mono">
        <span className="hidden text-muted group-hover:inline group-focus-visible:inline">{format.number(row.count / total, { style: "percent", maximumFractionDigits: 1 })}</span>
        <span className="text-foreground">{format.number(row.count)}</span>
      </span>
    </>
  );
  const rowClass = "group relative flex w-full items-center justify-between gap-3 px-2 py-1.5 text-xs";
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {title ? <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3> : null}
      {rows.length === 0 ? (
        <p className="py-2 text-xs text-muted">{t("noData")}</p>
      ) : (
        <ol className="flex flex-col gap-0.5">
          {rows.map((row) => (
            <li key={row.key}>
              {onSelect ? (
                <button
                  type="button"
                  aria-pressed={row.key === selected}
                  title={t("filters.by", { label: label(row.key) })}
                  className={`${rowClass} transition hover:bg-panel-2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan`}
                  onClick={() => onSelect(row.key)}
                >
                  {content(row)}
                </button>
              ) : (
                <div className={rowClass}>{content(row)}</div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Carte à onglets : plusieurs classements dans le même cadre (Pages | Sources…). */
export function TabbedCard<K extends string>({
  tabs,
  active,
  onChange,
  column,
  children,
}: {
  tabs: { key: K; label: string }[];
  active: K;
  onChange: (key: K) => void;
  column: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col border border-line">
      <div className="flex items-center justify-between gap-2 border-b border-line px-2">
        <div role="tablist" className="flex min-w-0 flex-wrap">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={tab.key === active}
              className={`-mb-px border-b-2 px-2 py-2 text-xs transition ${tab.key === active ? "border-cyan text-foreground" : "border-transparent text-muted hover:text-foreground"}`}
              onClick={() => onChange(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="shrink-0 text-[11px] uppercase tracking-wide text-muted">{column}</span>
      </div>
      <div role="tabpanel" className="p-2">
        {children}
      </div>
    </div>
  );
}
