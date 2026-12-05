// Briques des blocs de /admin/statistiques : panneau titré, chiffre avec variation, classement.

import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { panelClass } from "@/components/tournament/ui";
import { variation, type Trend } from "@/lib/admin-stats/period";

export function StatBlock({ id, title, hint, children }: { id: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className={`${panelClass} flex min-w-0 flex-col gap-4`} aria-labelledby={id}>
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-lg text-yellow">
          {title}
        </h2>
        {hint ? <p className="text-xs text-muted">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 gap-3">{children}</dl>;
}

/** Chiffre clé ; avec `trend`, la valeur est celle de la période et la variation est affichée dessous. */
export function StatTile({ label, value, trend, hint }: { label: string; value?: number; trend?: Trend; hint?: string }) {
  const t = useTranslations("adminStats");
  const format = useFormatter();
  const change = trend ? variation(trend) : null;
  return (
    <div className="flex min-w-0 flex-col gap-0.5 border border-line px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-mono text-2xl text-foreground">{format.number(trend ? trend.current : (value ?? 0))}</dd>
      {trend ? (
        <dd
          className={`text-xs ${change === null ? "text-muted" : change >= 0 ? "text-cyan" : "text-danger"}`}
          title={t("vsPrevious", { change: change === null ? "none" : signed(change) })}
        >
          {change === null ? "—" : `${signed(change)} %`}
        </dd>
      ) : null}
      {hint ? <dd className="text-xs text-muted">{hint}</dd> : null}
    </div>
  );
}

const signed = (value: number) => (value > 0 ? `+${value}` : String(value));

/** Classement avec une barre proportionnelle au premier. */
export function RankList({ title, rows, label = (key) => key }: { title: string; rows: { key: string; count: number }[]; label?: (key: string) => string }) {
  const t = useTranslations("adminStats");
  const format = useFormatter();
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="text-sm text-foreground">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-xs text-muted">{t("noData")}</p>
      ) : (
        <ol className="flex flex-col gap-1">
          {rows.map((row) => (
            <li key={row.key} className="relative flex items-baseline justify-between gap-3 px-2 py-1 text-xs">
              <span aria-hidden className="absolute inset-y-0 left-0 bg-cyan/10" style={{ width: `${(row.count / max) * 100}%` }} />
              <span className="relative min-w-0 break-words">{label(row.key)}</span>
              <span className="relative shrink-0 font-mono text-muted">{format.number(row.count)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
