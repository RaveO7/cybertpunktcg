"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useCachedJson } from "@/components/data-cache";
import { api } from "@/lib/client/api";
import { Link, useRouter } from "@/i18n/navigation";
import { intlLocale } from "@/i18n/config";
import { normalizeTournamentCode } from "@/lib/tournament/code";
import { useTournamentErrorMessage } from "./hooks";
import { inputClass, panelClass, primaryClass, Tag } from "./ui";

/** Haut de la page Tournois : rejoindre avec un code, organiser, puis ses propres tournois. */
export function TournamentsScreen() {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  // Dernière liste connue affichée aussitôt, rechargée à chaque visite.
  const list = useCachedJson("/api/tournaments", "tournamentListSchema");
  const rows = list.data?.tournaments ?? null;
  const loadError = list.error;
  const [name, setName] = useState("");
  const [format, setFormat] = useState<"boutique" | "competitif">("boutique");
  const [matchType, setMatchType] = useState<"bo1" | "bo3">("bo3");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const errorMessage = useTournamentErrorMessage();

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage(null);
    try {
      const { tournament } = await api("/api/tournaments", {
        body: { name: name.trim() || t("tournaments.defaultName"), format, matchType },
        schema: "createdTournamentSchema",
      });
      router.push({ pathname: "/tournois/[id]", params: { id: tournament.id } });
    } catch (error) {
      setMessage(errorMessage(error));
      setPending(false);
    }
  }

  function join(event: React.FormEvent) {
    event.preventDefault();
    const normalized = normalizeTournamentCode(code);
    if (!normalized) {
      setMessage(t("tournaments.invalidCode"));
      return;
    }
    router.push({ pathname: "/t/[code]", params: { code: normalized } });
  }

  const dateFormat = new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "medium" });

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1100px] flex-col gap-4 px-3 pt-4 sm:px-4 sm:pt-6">
      <h1 className="text-2xl text-yellow sm:text-4xl">{t("tournaments.title")}</h1>
      {message ? (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2 md:items-start">
        <form className={`${panelClass} flex flex-col gap-3`} onSubmit={join}>
          <h2 className="text-lg">{t("tournaments.joinTitle")}</h2>
          <div className="flex gap-2">
            <input
              className={`${inputClass} h-12 font-mono text-lg uppercase tracking-[0.2em]`}
              aria-label={t("tournaments.codeLabel")}
              aria-describedby="join-hint"
              value={code}
              maxLength={8}
              autoCapitalize="characters"
              autoComplete="off"
              inputMode="text"
              onChange={(event) => setCode(event.target.value)}
            />
            <button type="submit" className={`${primaryClass} h-12 shrink-0`}>
              {t("tournaments.joinButton")}
            </button>
          </div>
          <p id="join-hint" className="text-sm text-muted">
            {t("tournaments.joinHint")}
          </p>
        </form>

        <details className={panelClass}>
          <summary className="min-h-8 cursor-pointer text-lg">{t("tournaments.organize")}</summary>
          <form className="mt-3 flex flex-col gap-3" onSubmit={(event) => void create(event)}>
            <label className="flex flex-col gap-1">
              <span className="hud-label">{t("tournaments.name")}</span>
              <input className={inputClass} value={name} maxLength={60} placeholder={t("tournaments.defaultName")} onChange={(event) => setName(event.target.value)} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="hud-label">{t("tournaments.formatLabel")}</span>
                <select className={inputClass} value={format} onChange={(event) => setFormat(event.target.value as typeof format)}>
                  <option value="boutique">{t("tournaments.formats.boutique")}</option>
                  <option value="competitif">{t("tournaments.formats.competitif")}</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="hud-label">{t("tournaments.matchTypeLabel")}</span>
                <select className={inputClass} value={matchType} onChange={(event) => setMatchType(event.target.value as typeof matchType)}>
                  <option value="bo3">{t("tournaments.bo3")}</option>
                  <option value="bo1">{t("tournaments.bo1")}</option>
                </select>
              </label>
            </div>
            <p className="text-xs text-muted">{format === "boutique" ? t("tournaments.boutiqueHint") : t("tournaments.competitiveHint")}</p>
            <button type="submit" className={primaryClass} disabled={pending}>
              {t("tournaments.create")}
            </button>
          </form>
        </details>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg">{t("tournaments.mine")}</h2>
        {loadError ? <p className="text-sm text-danger">{t("tournaments.loadFailed")}</p> : null}
        {rows === null && !loadError ? <p className="text-sm text-muted">{t("common.loading")}</p> : null}
        {rows?.length === 0 ? <p className={`${panelClass} text-sm text-muted`}>{t("tournaments.empty")}</p> : null}
        {rows && rows.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((row) => (
              <li key={row.id}>
                <Link
                  href={row.role ? { pathname: "/tournois/[id]", params: { id: row.id } } : { pathname: "/t/[code]", params: { code: row.code } }}
                  className="flex h-full flex-col gap-2 border border-line bg-panel p-3 transition hover:border-cyan"
                >
                  <span className="text-base">{row.name}</span>
                  <span className="flex flex-wrap items-center gap-1">
                    <Tag tone={row.status === "termine" || row.status === "annule" ? "muted" : "cyan"}>{t(`tournaments.statuses.${row.status}`)}</Tag>
                    <Tag>{t(`tournaments.formats.${row.format}`)}</Tag>
                    <Tag tone="yellow">{row.role === "owner" ? t("tournaments.organizer") : row.role === "co" ? t("tournaments.coOrganizer") : t("tournaments.player")}</Tag>
                  </span>
                  <span className="text-xs text-muted">
                    {t("tournaments.playerCount", { n: row.playerCount })} · {dateFormat.format(new Date(row.createdAt))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
