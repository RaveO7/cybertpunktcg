import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { ReportArchetypes } from "@/components/decks/meta/reports/ReportArchetypes";
import { ReportEvolution } from "@/components/decks/meta/reports/ReportEvolution";
import { ReportNav } from "@/components/decks/meta/reports/ReportNav";
import { ReportRanking } from "@/components/decks/meta/reports/ReportRanking";
import { ReportTopCards } from "@/components/decks/meta/reports/ReportTopCards";
import { loadReport, reportMetadata, reportTexts } from "@/components/decks/meta/reports/report-pages";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { localizedPath } from "@/i18n/paths";
import { compareArchetypes, summarizeArchetypes, topCards } from "@/lib/meta-decks/report-summary";

type PageProps = { params: Promise<{ slug: string }> };

// Rendue à la première visite puis gardée une heure : l'import des decks méta est quotidien.
export const revalidate = 3600;

/** Cartes les plus jouées montrées sur la page. */
const TOP_CARDS = 12;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getLocale()]);
  return reportMetadata(locale, slug);
}

/** Page publique d'un rapport méta (cf. specs/decks/meta-reports) : tout est calculé à partir de l'import. */
export default async function MetaReportPage({ params }: PageProps) {
  const [{ slug }, locale] = await Promise.all([params, getLocale()]);
  const [report, texts] = await Promise.all([loadReport(slug, locale), reportTexts(locale)]);
  if (!report) notFound();
  const { t } = texts;
  const archetypes = summarizeArchetypes(report.rows);
  const title = texts.title(report);

  return (
    <div className="flex min-w-0 flex-col pb-10">
      <Breadcrumbs
        locale={locale}
        items={[
          { name: t("meta.title"), path: localizedPath("metaDecks", locale) },
          { name: t("reports.title"), path: localizedPath("metaReports", locale) },
          { name: title, path: localizedPath("metaReport", locale, { slug }) },
        ]}
      />
      <article className="mx-auto flex w-full min-w-0 max-w-[1100px] flex-col gap-8 px-3 pt-4 sm:px-4 sm:pt-6">
        <header className="flex flex-col gap-1">
          <p className="text-xs uppercase tracking-wider text-cyan">
            {texts.kind(report)} · <time dateTime={report.date.toISOString().slice(0, 10)}>{texts.date(report)}</time>
          </p>
          <h1 className="text-2xl text-yellow sm:text-4xl">{title}</h1>
          <p className="text-sm text-muted">
            {t("reports.decks", { n: report.decks })} · {t("reports.winner", { winner: texts.winner(report) })}
          </p>
        </header>
        <ReportRanking locale={locale} rows={report.rows} />
        <ReportArchetypes locale={locale} archetypes={archetypes} />
        <ReportTopCards locale={locale} cards={topCards(report.rows, TOP_CARDS)} />
        {report.previous && report.previousArchetypes ? (
          <ReportEvolution locale={locale} previous={texts.title(report.previous)} evolution={compareArchetypes(archetypes, report.previousArchetypes)} />
        ) : null}
        <ReportNav locale={locale} previous={report.previous} next={report.next} sourceUrl={report.sourceUrl} titleOf={texts.title} />
      </article>
    </div>
  );
}
