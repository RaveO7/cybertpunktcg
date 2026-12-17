import type { Metadata } from "next";
import { cache } from "react";
import type { Locale } from "@/i18n/config";
import { formatterFor, translatorFor } from "@/i18n/server";
import { cardLanguage } from "@/lib/cards/default-printing";
import { metaReportsFeedPath } from "@/lib/meta-decks/report-feed";
import { reportTitle, summarizeArchetypes } from "@/lib/meta-decks/report-summary";
import { getMetaReport, type MetaReportSummary, type ReportKind } from "@/lib/meta-decks/reports";
import { prisma } from "@/lib/prisma";
import { pageMetadata, privateMetadata } from "@/lib/seo/metadata";

const KIND_KEYS = { weekly: "meta.kindWeekly", tournament: "meta.kindTournament", season: "meta.kindSeason" } as const satisfies Record<ReportKind, string>;

/**
 * Textes d'un rapport dans une langue, partagés par sa page, l'index et le fil RSS : titre, type, date,
 * description générée (aucun texte rédigé à la main).
 */
export async function reportTexts(locale: Locale) {
  const t = await translatorFor(locale, "decks");
  const format = formatterFor(locale);
  const title = (report: { slug: string; name: string }) => reportTitle(report, (values) => t("reports.weeklyTitle", values));
  const kind = (report: { kind: ReportKind }) => t(KIND_KEYS[report.kind]);
  const date = (report: { date: Date }) => format.dateTime(report.date, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const winner = (report: Pick<MetaReportSummary, "winner">) => report.winner.map((legend) => legend.name).join(" / ") || "—";
  return {
    t,
    title,
    kind,
    date,
    winner,
    description: (report: MetaReportSummary, archetypes: number) =>
      t("reports.reportDescription", { kind: kind(report), date: date(report), winner: winner(report), archetypes, decks: report.decks }),
  };
}

/** Un rapport, lu une fois par requête pour les métadonnées et la page. */
export const loadReport = cache((slug: string, locale: Locale) => getMetaReport(prisma, slug, cardLanguage(locale)));

/** Métadonnées de la page d'un rapport : indexable, type article, fil RSS déclaré ; rapport inconnu : non indexé. */
export async function reportMetadata(locale: Locale, slug: string): Promise<Metadata> {
  const [report, texts] = await Promise.all([loadReport(slug, locale), reportTexts(locale)]);
  if (!report) return privateMetadata;
  return pageMetadata({
    locale,
    page: { key: "metaReport", params: { slug } },
    title: texts.title(report),
    description: texts.description(report, summarizeArchetypes(report.rows).length),
    type: "article",
    feed: metaReportsFeedPath(locale),
  });
}
