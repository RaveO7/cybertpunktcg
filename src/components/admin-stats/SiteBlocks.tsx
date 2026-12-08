"use client";

// Blocs Comptes, Activité, Tournois et boutiques, Santé technique de /admin/statistiques.

import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { Parsed } from "@/lib/client/api";
import { RankList, StatBlock, StatGrid, StatTile } from "./StatParts";
import { TrendChart } from "./TrendChart";

type Statistics = Parsed<"adminStatisticsSchema">;

const LOGINS = new Set(["password", "google", "apple"]);
const TOURNAMENT_STATUSES = new Set(["inscriptions", "suisse", "top_cut", "termine", "annule"]);
const SHOP_STATUSES = new Set(["pending", "verified", "rejected"]);

export function AccountsBlock({ accounts }: { accounts: Statistics["accounts"] }) {
  const t = useTranslations("adminStats.accounts");
  return (
    <StatBlock id="stats-accounts" title={t("title")} hint={t("hint")}>
      <TrendChart
        days={accounts.daily.map((day) => day.day)}
        metrics={[
          { key: "connections", label: t("connections"), trend: accounts.connections, values: accounts.daily.map((day) => day.connections) },
          { key: "created", label: t("created"), trend: accounts.created, values: accounts.daily.map((day) => day.created) },
        ]}
      />
      <p className="-mt-3 text-[11px] text-muted">{t("connectionsHint")}</p>
      <StatGrid>
        <StatTile label={t("total")} value={accounts.total} />
        <StatTile label={t("active")} value={accounts.active} hint={t("activeHint")} />
        <StatTile label={t("public")} value={accounts.public} />
      </StatGrid>
      <RankList
        title={t("logins")}
        rows={accounts.logins}
        label={(key) => (LOGINS.has(key) ? t(`login.${key as "password" | "google" | "apple"}`) : key)}
      />
    </StatBlock>
  );
}

export function ActivityBlock({ activity }: { activity: Statistics["activity"] }) {
  const t = useTranslations("adminStats.activity");
  const keys = ["collectionLines", "decks", "wishlist", "sales", "sellAlerts", "shares", "pushSubscriptions"] as const;
  return (
    <StatBlock id="stats-activity" title={t("title")}>
      <StatGrid>
        {keys.map((key) => (
          <StatTile key={key} label={t(key)} trend={activity[key]} />
        ))}
      </StatGrid>
    </StatBlock>
  );
}

export function TournamentsBlock({ tournaments }: { tournaments: Statistics["tournaments"] }) {
  const t = useTranslations("adminStats.tournaments");
  const tTournaments = useTranslations("tournaments.statuses");
  const tShops = useTranslations("shops.adminTabs");
  const pending = tournaments.shops.find((row) => row.key === "pending")?.count ?? 0;
  return (
    <StatBlock id="stats-tournaments" title={t("title")}>
      <StatGrid>
        <StatTile label={t("created")} trend={tournaments.created} />
        <StatTile label={t("players")} trend={tournaments.players} />
        <StatTile label={t("upcomingOfficial")} value={tournaments.upcomingOfficial} />
        <StatTile label={tShops("pending")} value={pending} />
      </StatGrid>
      <div className="grid gap-4 sm:grid-cols-2">
        <RankList
          title={t("byStatus")}
          rows={tournaments.byStatus}
          label={(key) => (TOURNAMENT_STATUSES.has(key) ? tTournaments(key as "inscriptions") : key)}
        />
        <RankList
          title={t("shops")}
          rows={tournaments.shops}
          label={(key) => (SHOP_STATUSES.has(key) ? tShops(key as "pending") : key)}
        />
      </div>
      <Link href="/admin/boutiques" className={`self-start text-sm underline-offset-4 hover:underline ${pending > 0 ? "text-yellow" : "text-cyan"}`}>
        {t("review")} →
      </Link>
    </StatBlock>
  );
}

export function HealthBlock({ health }: { health: Statistics["health"] }) {
  const t = useTranslations("adminStats.health");
  const tStats = useTranslations("adminStats");
  const format = useFormatter();
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  return (
    <StatBlock id="stats-health" title={t("title")}>
      <StatGrid>
        <StatTile label={t("clientErrors")} trend={health.clientErrors} />
      </StatGrid>
      <RankList title={t("topErrors")} rows={health.topErrors} />
      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{t("jobs")}</h3>
        {health.jobs.length === 0 ? <p className="text-xs text-muted">{tStats("noData")}</p> : null}
        <ul className="flex flex-col gap-2">
          {health.jobs.map((job) => (
            <li key={job.name} className="flex flex-col gap-0.5 border border-line px-3 py-2 text-xs text-muted">
              <span className="font-mono text-foreground">{job.name}</span>
              <span>{t("lastRun", { date: date(job.lastRunAt) })}</span>
              <span>{job.lastSuccessAt ? t("lastSuccess", { date: date(job.lastSuccessAt) }) : t("neverSucceeded")}</span>
              {job.consecutiveFailures > 0 ? <span className="text-danger">{t("failures", { n: job.consecutiveFailures })}</span> : null}
            </li>
          ))}
        </ul>
      </div>
      {health.speedInsightsUrl ? (
        <a href={health.speedInsightsUrl} target="_blank" rel="noreferrer" className="self-start text-sm text-cyan underline-offset-4 hover:underline">
          {t("speedInsights")} ↗
        </a>
      ) : null}
    </StatBlock>
  );
}
