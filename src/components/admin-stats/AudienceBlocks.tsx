// Blocs Audience (suivi maison, filtrable) et Vercel Analytics de /admin/statistiques (rendus par AdminStatistics, client).

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { AudienceFilterKey, AudienceFilters } from "@/lib/admin-stats/filters";
import type { Parsed } from "@/lib/client/api";
import { RankList, StatBlock, StatGrid, StatTile, TabbedCard } from "./StatParts";
import { TrendChart } from "./TrendChart";
import { useAudienceLabels } from "./use-audience-labels";

type Statistics = Parsed<"adminStatisticsSchema">;
type Audience = Statistics["audience"];

const CARDS = [
  [
    { key: "path", rows: "paths" },
    { key: "referrer", rows: "referrers" },
  ],
  [
    { key: "country", rows: "countries" },
    { key: "locale", rows: "locales" },
  ],
  [{ key: "device", rows: "devices" }],
] as const satisfies { key: AudienceFilterKey; rows: keyof Audience }[][];

type CardTab = (typeof CARDS)[number][number];

/** Classements à onglets ; un clic sur une ligne filtre tout le bloc sur cette valeur (un second clic l'enlève). */
function BreakdownCard({ tabs, audience, filters, onFilter }: { tabs: readonly CardTab[]; audience: Audience; filters: AudienceFilters; onFilter: (key: AudienceFilterKey, value: string) => void }) {
  const t = useTranslations("adminStats");
  const label = useAudienceLabels();
  const [active, setActive] = useState<AudienceFilterKey>(tabs[0].key);
  const tab = tabs.find((item) => item.key === active) ?? tabs[0];
  return (
    <TabbedCard tabs={tabs.map((item) => ({ key: item.key, label: t(`filters.${item.key}`) }))} active={tab.key} onChange={setActive} column={t("audience.views")}>
      <RankList rows={audience[tab.rows]} label={(value) => label(tab.key, value)} selected={filters[tab.key]} onSelect={(value) => onFilter(tab.key, value)} />
    </TabbedCard>
  );
}

/** Filtres posés, chacun retirable, et rappel de leur portée. */
function FilterBar({ filters, onFilter, onClear }: { filters: AudienceFilters; onFilter: (key: AudienceFilterKey, value: string) => void; onClear: () => void }) {
  const t = useTranslations("adminStats.filters");
  const label = useAudienceLabels();
  const entries = Object.entries(filters).filter((entry): entry is [AudienceFilterKey, string] => Boolean(entry[1]));
  if (entries.length === 0) return <p className="text-xs text-muted">{t("hint")}</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {entries.map(([key, value]) => (
        <button
          key={key}
          type="button"
          aria-label={t("remove", { label: `${t(key)} : ${label(key, value)}` })}
          className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-cyan/50 bg-cyan/10 px-3 py-1 text-xs text-foreground transition hover:border-cyan"
          onClick={() => onFilter(key, value)}
        >
          <span className="text-muted">{t(key)}</span>
          <span className="min-w-0 truncate">{label(key, value)}</span>
          <span aria-hidden className="text-muted">✕</span>
        </button>
      ))}
      <button type="button" className="text-xs text-muted underline-offset-4 hover:text-foreground hover:underline" onClick={onClear}>
        {t("clear")}
      </button>
    </div>
  );
}

export function AudienceBlock({
  audience,
  filters,
  onFilter,
  onClear,
}: {
  audience: Audience;
  filters: AudienceFilters;
  onFilter: (key: AudienceFilterKey, value: string) => void;
  onClear: () => void;
}) {
  const t = useTranslations("adminStats.audience");
  const days = audience.daily.map((day) => day.day);
  return (
    <StatBlock id="stats-audience" title={t("title")} hint={t("hint")}>
      <FilterBar filters={filters} onFilter={onFilter} onClear={onClear} />
      <TrendChart
        days={days}
        metrics={[
          { key: "visitors", label: t("visitors"), trend: audience.visitors, values: audience.daily.map((day) => day.visitors) },
          { key: "views", label: t("views"), trend: audience.views, values: audience.daily.map((day) => day.views) },
        ]}
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {CARDS.map((tabs) => (
          <BreakdownCard key={tabs[0].key} tabs={tabs} audience={audience} filters={filters} onFilter={onFilter} />
        ))}
      </div>
    </StatBlock>
  );
}

export function VercelBlock({ vercel }: { vercel: Statistics["vercel"] }) {
  const t = useTranslations("adminStats.vercel");
  const tAudience = useTranslations("adminStats.audience");
  const format = useFormatter();
  return (
    <StatBlock id="stats-vercel" title={t("title")} hint={vercel.status === "ok" ? t("window", { date: format.dateTime(new Date(vercel.since), { dateStyle: "medium" }) }) : undefined}>
      {vercel.status === "unconfigured" ? <p className="text-sm text-muted">{t("unconfigured")}</p> : null}
      {vercel.status === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {t("error")}
        </p>
      ) : null}
      {vercel.status === "ok" ? (
        <>
          <StatGrid>
            <StatTile label={tAudience("views")} value={vercel.views} />
            <StatTile label={tAudience("visitors")} value={vercel.visitors} />
          </StatGrid>
          <RankList title={t("routes")} rows={vercel.routes.map((route) => ({ key: route.key, count: route.views }))} />
        </>
      ) : null}
    </StatBlock>
  );
}
