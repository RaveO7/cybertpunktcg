"use client";

// Blocs Audience (suivi maison) et Vercel Analytics de /admin/statistiques.

import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { Parsed } from "@/lib/client/api";
import { DailyBars } from "./DailyBars";
import { RankList, StatBlock, StatGrid, StatTile } from "./StatParts";

type Statistics = Parsed<"adminStatisticsSchema">;

/** Nom d'un pays ou d'une langue dans la langue de l'interface ; code brut si le navigateur ne le connaît pas. */
function useDisplayName(type: "region" | "language") {
  const locale = useLocale();
  const names = new Intl.DisplayNames([locale], { type, fallback: "code" });
  return (code: string) => {
    try {
      return names.of(code) ?? code;
    } catch {
      // Code mal formé (en-tête de pays inattendu) : affiché tel quel, sans casser le classement.
      return code;
    }
  };
}

export function AudienceBlock({ audience }: { audience: Statistics["audience"] }) {
  const t = useTranslations("adminStats.audience");
  const country = useDisplayName("region");
  const language = useDisplayName("language");
  const devices = new Set(["mobile", "tablet", "desktop"]);
  return (
    <StatBlock id="stats-audience" title={t("title")} hint={t("hint")}>
      <StatGrid>
        <StatTile label={t("views")} trend={audience.views} />
        <StatTile label={t("visitors")} trend={audience.visitors} />
      </StatGrid>
      <DailyBars days={audience.daily} />
      <div className="grid gap-4 sm:grid-cols-2">
        <RankList title={t("paths")} rows={audience.paths} />
        <RankList title={t("referrers")} rows={audience.referrers} />
        <RankList
          title={t("devices")}
          rows={audience.devices}
          label={(key) => (devices.has(key) ? t(`device.${key as "mobile" | "tablet" | "desktop"}`) : key)}
        />
        <RankList title={t("countries")} rows={audience.countries} label={country} />
        <RankList title={t("locales")} rows={audience.locales} label={language} />
      </div>
    </StatBlock>
  );
}

export function VercelBlock({ vercel }: { vercel: Statistics["vercel"] }) {
  const t = useTranslations("adminStats.vercel");
  const tAudience = useTranslations("adminStats.audience");
  const format = useFormatter();
  return (
    <StatBlock id="stats-vercel" title={t("title")}>
      {vercel.status === "unconfigured" ? <p className="text-sm text-muted">{t("unconfigured")}</p> : null}
      {vercel.status === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {t("error")}
        </p>
      ) : null}
      {vercel.status === "ok" ? (
        <>
          <p className="text-xs text-muted">{t("window", { date: format.dateTime(new Date(vercel.since), { dateStyle: "medium" }) })}</p>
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
