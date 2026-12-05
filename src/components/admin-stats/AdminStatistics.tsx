"use client";

// Page /admin/statistiques (cf. specs/admin/statistics) : période choisie (dans l'URL), chargement, six blocs.
// L'accès est vérifié par l'API : un compte non administrateur voit un refus.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { buttonClass, primaryClass } from "@/components/tournament/ui";
import { PERIOD_DAYS, type PeriodDays } from "@/lib/admin-stats/period";
import { ApiError, api, type Parsed } from "@/lib/client/api";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";
import { AudienceBlock, VercelBlock } from "./AudienceBlocks";
import { AccountsBlock, ActivityBlock, HealthBlock, TournamentsBlock } from "./SiteBlocks";

type Statistics = Parsed<"adminStatisticsSchema">;
type Load =
  | { status: "loading"; data: Statistics | null }
  | { status: "ok"; data: Statistics }
  | { status: "forbidden" }
  | { status: "failed"; message: string };

export function AdminStatistics({ initialDays }: { initialDays: PeriodDays }) {
  const t = useTranslations("adminStats");
  const tShops = useTranslations("shops");
  const tCommon = useTranslations("common");
  const requestError = useApiErrorMessage();
  const [days, setDays] = useState(initialDays);
  const [load, setLoad] = useState<Load>({ status: "loading", data: null });

  useEffect(() => {
    const controller = new AbortController();
    api(`/api/admin/statistics?days=${days}`, { schema: "adminStatisticsSchema", cache: "no-store", signal: controller.signal }).then(
      (data) => setLoad({ status: "ok", data }),
      (failure: unknown) => {
        if (controller.signal.aborted) return;
        if (failure instanceof ApiError && (failure.status === 401 || failure.status === 403)) setLoad({ status: "forbidden" });
        else setLoad({ status: "failed", message: requestError(failure, t("loadFailed")) });
      },
    );
    return () => controller.abort();
  }, [days, requestError, t]);

  function choose(next: PeriodDays) {
    if (next === days) return;
    setDays(next);
    setLoad((current) => ({ status: "loading", data: "data" in current ? current.data : null }));
    // Période gardée dans l'adresse : un rechargement ou un lien rouvre la même vue.
    const url = new URL(window.location.href);
    url.searchParams.set("jours", String(next));
    window.history.replaceState(null, "", url);
  }

  if (load.status === "forbidden") return <p className="p-6 text-center text-sm text-muted">{tShops("adminOnly")}</p>;
  const data = "data" in load ? load.data : null;

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1200px] flex-col gap-4 px-3 py-4 sm:px-4 sm:py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl text-yellow sm:text-3xl">{t("title")}</h1>
        <div role="group" aria-label={t("period")} className="flex gap-2">
          {PERIOD_DAYS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === days}
              className={value === days ? primaryClass : buttonClass}
              onClick={() => choose(value)}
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
        <div className={`grid min-w-0 gap-4 lg:grid-cols-2 ${load.status === "loading" ? "opacity-60" : ""}`} aria-busy={load.status === "loading"}>
          <div className="lg:col-span-2">
            <AudienceBlock audience={data.audience} />
          </div>
          <VercelBlock vercel={data.vercel} />
          <AccountsBlock accounts={data.accounts} />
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
