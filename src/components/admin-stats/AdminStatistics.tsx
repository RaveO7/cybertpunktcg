"use client";

// Page /admin/statistiques (cf. specs/admin/statistics) : période et filtres d'audience gardés dans l'adresse,
// chargement, blocs. L'accès est vérifié par l'API : un compte non administrateur voit un refus.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { writeFilters, type AudienceFilterKey, type AudienceFilters } from "@/lib/admin-stats/filters";
import { PERIOD_DAYS, type PeriodDays } from "@/lib/admin-stats/period";
import { ApiError, api, type Parsed } from "@/lib/client/api";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";
import { AudienceBlock, VercelBlock } from "./AudienceBlocks";
import { OutboundClicksBlock } from "./OutboundClicksBlock";
import { AccountsBlock, ActivityBlock, HealthBlock, TournamentsBlock } from "./SiteBlocks";
import { JourneyBlock, UsageBlock } from "./UsageBlocks";

type Statistics = Parsed<"adminStatisticsSchema">;
type Load =
  | { status: "loading"; data: Statistics | null }
  | { status: "ok"; data: Statistics }
  | { status: "forbidden" }
  | { status: "failed"; message: string };

type View = { days: PeriodDays; filters: AudienceFilters };

export function AdminStatistics({ initialDays, initialFilters }: { initialDays: PeriodDays; initialFilters: AudienceFilters }) {
  const t = useTranslations("adminStats");
  const tShops = useTranslations("shops");
  const tCommon = useTranslations("common");
  const requestError = useApiErrorMessage();
  const [view, setView] = useState<View>({ days: initialDays, filters: initialFilters });
  const [load, setLoad] = useState<Load>({ status: "loading", data: null });
  const query = writeFilters(new URLSearchParams({ days: String(view.days) }), view.filters).toString();

  useEffect(() => {
    const controller = new AbortController();
    api(`/api/admin/statistics?${query}`, { schema: "adminStatisticsSchema", cache: "no-store", signal: controller.signal }).then(
      (data) => setLoad({ status: "ok", data }),
      (failure: unknown) => {
        if (controller.signal.aborted) return;
        if (failure instanceof ApiError && (failure.status === 401 || failure.status === 403)) setLoad({ status: "forbidden" });
        else setLoad({ status: "failed", message: requestError(failure, t("loadFailed")) });
      },
    );
    return () => controller.abort();
  }, [query, requestError, t]);

  function show(next: View) {
    setView(next);
    setLoad((current) => ({ status: "loading", data: "data" in current ? current.data : null }));
    // Période et filtres gardés dans l'adresse : un rechargement ou un lien rouvre la même vue.
    const url = new URL(window.location.href);
    url.searchParams.set("jours", String(next.days));
    writeFilters(url.searchParams, next.filters);
    window.history.replaceState(null, "", url);
  }

  /** Pose le filtre, ou l'enlève s'il est déjà posé sur cette valeur. */
  function toggleFilter(key: AudienceFilterKey, value: string) {
    show({ ...view, filters: { ...view.filters, [key]: view.filters[key] === value ? undefined : value } });
  }

  if (load.status === "forbidden") return <p className="p-6 text-center text-sm text-muted">{tShops("adminOnly")}</p>;
  const data = "data" in load ? load.data : null;

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1200px] flex-col gap-5 px-3 py-4 sm:px-4 sm:py-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl text-yellow sm:text-3xl">{t("title")}</h1>
          <p className="text-xs text-muted">{t("subtitle", { n: view.days })}</p>
        </div>
        <div role="group" aria-label={t("period")} className="inline-flex border border-line bg-panel p-0.5">
          {PERIOD_DAYS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === view.days}
              className={`h-8 px-3 text-sm transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan ${value === view.days ? "bg-panel-2 text-foreground" : "text-muted hover:text-foreground"}`}
              onClick={() => value !== view.days && show({ ...view, days: value })}
            >
              {t("days", { n: value })}
            </button>
          ))}
        </div>
      </div>
      {load.status === "failed" ? (
        <p role="alert" className="text-sm text-danger">
          {load.message}
        </p>
      ) : null}
      {data ? (
        <div className={`grid min-w-0 items-start gap-5 transition-opacity lg:grid-cols-2 ${load.status === "loading" ? "opacity-60" : ""}`} aria-busy={load.status === "loading"}>
          <div className="min-w-0 lg:col-span-2">
            <AudienceBlock audience={data.audience} filters={view.filters} onFilter={toggleFilter} onClear={() => show({ ...view, filters: {} })} />
          </div>
          <div className="min-w-0 lg:col-span-2">
            <OutboundClicksBlock outboundClicks={data.outboundClicks} />
          </div>
          <div className="min-w-0 lg:col-span-2">
            <UsageBlock usage={data.usage} />
          </div>
          <AccountsBlock accounts={data.accounts} />
          <JourneyBlock journey={data.journey} />
          <VercelBlock vercel={data.vercel} />
          <ActivityBlock activity={data.activity} />
          <TournamentsBlock tournaments={data.tournaments} />
          <HealthBlock health={data.health} />
        </div>
      ) : load.status === "loading" ? (
        <p className="text-sm text-muted">{tCommon("loading")}</p>
      ) : null}
    </div>
  );
}
