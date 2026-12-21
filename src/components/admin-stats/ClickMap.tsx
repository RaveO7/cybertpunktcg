"use client";

// Page /admin/statistiques/clics (cf. specs/admin/statistics) : choix de la période, de l'appareil et de la page,
// nombres et aperçu de la page avec ses clics. L'accès est vérifié par l'API : un non-administrateur voit un refus.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PERIOD_DAYS, type PeriodDays } from "@/lib/admin-stats/period";
import { ApiError, api, type Parsed } from "@/lib/client/api";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";
import { ClickMapPreview } from "./ClickMapPreview";
import { StatGrid, StatTile } from "./StatParts";

type Map = Parsed<"clickMapSchema">;
type Device = "mobile" | "desktop";
type Load = { status: "loading"; data: Map | null } | { status: "ok"; data: Map } | { status: "forbidden" } | { status: "failed"; message: string };
type View = { days: PeriodDays; device: Device; path?: string };

const DEVICES: Device[] = ["mobile", "desktop"];
const toggleClass = (active: boolean) =>
  `h-8 px-3 text-sm transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan ${active ? "bg-panel-2 text-foreground" : "text-muted hover:text-foreground"}`;

export function ClickMap() {
  const t = useTranslations("adminStats");
  const tShops = useTranslations("shops");
  const tCommon = useTranslations("common");
  const requestError = useApiErrorMessage();
  const [view, setView] = useState<View>({ days: 30, device: "mobile" });
  const [load, setLoad] = useState<Load>({ status: "loading", data: null });
  const query = new URLSearchParams({ days: String(view.days), device: view.device, ...(view.path ? { path: view.path } : {}) }).toString();

  useEffect(() => {
    const controller = new AbortController();
    api(`/api/admin/click-map?${query}`, { schema: "clickMapSchema", cache: "no-store", signal: controller.signal }).then(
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
  }

  if (load.status === "forbidden") return <p className="p-6 text-center text-sm text-muted">{tShops("adminOnly")}</p>;
  const data = "data" in load ? load.data : null;
  // Chemin à jeton masqué (« /classeur/[token] ») : aucune adresse réelle à ouvrir.
  const masked = data?.path?.includes("[") ?? false;

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1400px] flex-col gap-5 px-3 py-4 sm:px-4 sm:py-6">
      <div className="flex flex-col gap-1 border-b border-line pb-4">
        <Link href="/admin/statistiques" className="self-start text-sm text-cyan underline-offset-4 hover:underline">
          ← {t("clicks.back")}
        </Link>
        <h1 className="text-2xl text-yellow sm:text-3xl">{t("clicks.title")}</h1>
        <p className="text-xs text-muted">{t("clicks.subtitle", { n: view.days })}</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label={t("period")} className="inline-flex border border-line bg-panel p-0.5">
          {PERIOD_DAYS.map((value) => (
            <button key={value} type="button" aria-pressed={value === view.days} className={toggleClass(value === view.days)} onClick={() => show({ ...view, days: value })}>
              {t("days", { n: value })}
            </button>
          ))}
        </div>
        <div role="group" aria-label={t("clicks.device")} className="inline-flex border border-line bg-panel p-0.5">
          {DEVICES.map((value) => (
            <button key={value} type="button" aria-pressed={value === view.device} className={toggleClass(value === view.device)} onClick={() => show({ ...view, device: value, path: undefined })}>
              {t(`audience.device.${value}`)}
            </button>
          ))}
        </div>
        {data && data.pages.length > 0 ? (
          <label className="flex min-w-0 flex-col gap-1 text-xs text-muted">
            {t("clicks.page")}
            <select
              value={data.path ?? ""}
              onChange={(event) => show({ ...view, path: event.target.value })}
              className="h-9 max-w-full border border-line-field bg-background px-2 text-sm text-foreground focus:border-cyan focus:outline-none"
            >
              {data.pages.map((page) => (
                <option key={page.key} value={page.key}>
                  {page.key} ({page.count})
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {load.status === "failed" ? (
        <p role="alert" className="text-sm text-danger">
          {load.message}
        </p>
      ) : null}
      {data ? (
        <div className={`flex min-w-0 flex-col gap-4 transition-opacity ${load.status === "loading" ? "opacity-60" : ""}`} aria-busy={load.status === "loading"}>
          {data.path ? (
            <>
              <StatGrid>
                <StatTile label={t("clicks.total")} value={data.total} />
                <StatTile label={t("clicks.rage")} value={data.rage} />
                <StatTile label={t("clicks.dead")} value={data.dead} />
              </StatGrid>
              <p className="text-xs text-muted">{masked ? t("clicks.masked") : t("clicks.legend")}</p>
              {masked ? null : <ClickMapPreview src={`/fr${data.path === "/" ? "" : data.path}`} path={data.path} device={view.device} points={data.points} />}
            </>
          ) : (
            <p className="text-sm text-muted">{t("clicks.noPage")}</p>
          )}
        </div>
      ) : load.status === "loading" ? (
        <p className="text-sm text-muted">{tCommon("loading")}</p>
      ) : null}
    </div>
  );
}
