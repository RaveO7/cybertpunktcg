"use client";

// Page /admin : liens vers les statistiques et la vérification des boutiques, import des decks méta à la demande
// (cf. specs/decks/meta). L'accès est vérifié par l'API : un compte non administrateur voit un refus.

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { buttonClass, panelClass, primaryClass } from "@/components/tournament/ui";
import { Link } from "@/i18n/navigation";
import { ApiError, api, type Parsed } from "@/lib/client/api";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";

type Job = Parsed<"adminMetaJobSchema">["job"];
type ImportResult = Parsed<"adminMetaImportSchema">["result"];
type Access = "loading" | "ok" | "forbidden" | "failed";

export function MetaImportAdmin() {
  const t = useTranslations("decks.metaImport");
  const tShops = useTranslations("shops");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const requestError = useApiErrorMessage();
  const [access, setAccess] = useState<Access>("loading");
  const [job, setJob] = useState<Job>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api("/api/admin/meta-decks", { schema: "adminMetaJobSchema", cache: "no-store" }).then(
      (body) => {
        setJob(body.job);
        setAccess("ok");
      },
      (failure: unknown) => {
        setAccess(failure instanceof ApiError && (failure.status === 401 || failure.status === 403) ? "forbidden" : "failed");
      },
    );
  }, []);

  async function run() {
    setRunning(true);
    setResult(null);
    setError(null);
    try {
      const body = await api("/api/admin/meta-decks", { method: "POST", schema: "adminMetaImportSchema" });
      setResult(body.result);
      setJob(body.job);
    } catch (failure) {
      setError(requestError(failure, t("runFailed")));
    } finally {
      setRunning(false);
    }
  }

  if (access === "forbidden") return <p className="p-6 text-center text-sm text-muted">{tShops("adminOnly")}</p>;
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1000px] flex-col gap-4 px-3 py-4 sm:px-4 sm:py-6">
      <h1 className="text-2xl text-yellow sm:text-3xl">{t("title")}</h1>
      <div className="flex flex-wrap gap-2">
        <Link href="/admin/statistiques" className={buttonClass}>
          {t("statsLink")}
        </Link>
        <Link href="/admin/boutiques" className={buttonClass}>
          {t("shopsLink")}
        </Link>
      </div>
      <section className={`${panelClass} flex flex-col gap-3`} aria-labelledby="meta-import-title">
        <h2 id="meta-import-title" className="text-lg">
          {t("importTitle")}
        </h2>
        <p className="text-sm text-muted">{t("importHint")}</p>
        {access === "loading" ? <p className="text-sm text-muted">{tCommon("loading")}</p> : null}
        {access === "failed" ? <p className="text-sm text-danger">{t("runFailed")}</p> : null}
        {access === "ok" ? (
          <div className="flex flex-col gap-1 text-xs text-muted">
            {job ? (
              <>
                <p>{t("lastRun", { date: date(job.lastRunAt) })}</p>
                {job.lastSuccessAt ? <p>{t("lastSuccess", { date: date(job.lastSuccessAt) })}</p> : null}
                {job.lastError ? <p className="break-words text-danger">{t("lastError", { error: job.lastError })}</p> : null}
              </>
            ) : (
              <p>{t("never")}</p>
            )}
          </div>
        ) : null}
        <button type="button" className={`${primaryClass} self-start`} disabled={access !== "ok" || running} onClick={() => void run()}>
          {running ? t("running") : t("run")}
        </button>
        <div aria-live="polite" className="flex flex-col gap-1 text-sm">
          {result?.status === "imported" ? (
            <>
              <p className="text-cyan">{t("imported", { events: result.events, decks: result.decks })}</p>
              {result.unreadable.length > 0 ? (
                <p className="break-words text-danger">{t("unreadable", { n: result.unreadable.length, pages: result.unreadable.join(", ") })}</p>
              ) : null}
            </>
          ) : null}
          {result?.status === "failed" ? <p className="break-words text-danger">{t("failed", { reason: result.reason })}</p> : null}
          {error ? (
            <p role="alert" className="text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
