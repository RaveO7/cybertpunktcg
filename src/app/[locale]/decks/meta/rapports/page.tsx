import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ReportLegends } from "@/components/decks/meta/reports/ReportLegends";
import { reportTexts } from "@/components/decks/meta/reports/report-pages";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { Link } from "@/i18n/navigation";
import { localizedPath } from "@/i18n/paths";
import { cardLanguage } from "@/lib/cards/default-printing";
import { metaReportsFeedPath } from "@/lib/meta-decks/report-feed";
import { listMetaReports } from "@/lib/meta-decks/reports";
import { prisma } from "@/lib/prisma";
import { pageMetadata } from "@/lib/seo/metadata";

// Gardée une heure : l'import des decks méta est quotidien.
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = await getTranslations({ locale, namespace: "decks" });
  return pageMetadata({
    locale,
    page: { key: "metaReports" },
    title: t("reports.metaTitle"),
    description: t("reports.metaDescription"),
    feed: metaReportsFeedPath(locale),
  });
}

/** Index public des rapports méta (cf. specs/decks/meta-reports), du plus récent au plus ancien. */
export default async function MetaReportsPage() {
  const locale = await getLocale();
  const [texts, reports] = await Promise.all([reportTexts(locale), listMetaReports(prisma, cardLanguage(locale))]);
  const { t } = texts;
  return (
    <div className="flex min-w-0 flex-col pb-10">
      <Breadcrumbs
        locale={locale}
        items={[
          { name: t("meta.title"), path: localizedPath("metaDecks", locale) },
          { name: t("reports.title"), path: localizedPath("metaReports", locale) },
        ]}
      />
      <div className="mx-auto flex w-full min-w-0 max-w-[1100px] flex-col gap-5 px-3 pt-4 sm:px-4 sm:pt-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl text-yellow sm:text-4xl">{t("reports.title")}</h1>
          <p className="max-w-2xl text-sm text-muted">{t("reports.subtitle")}</p>
          <a href={metaReportsFeedPath(locale)} className="mt-1 self-start text-xs text-cyan underline-offset-2 hover:underline">
            {t("reports.rss")}
          </a>
        </header>
        {reports.length === 0 ? <p className="text-sm text-muted">{t("reports.empty")}</p> : null}
        <ul className="flex flex-col gap-2">
          {reports.map((report) => (
            <li key={report.slug}>
              <Link
                href={{ pathname: "/decks/meta/rapports/[slug]", params: { slug: report.slug } }}
                className="flex flex-col gap-2 border border-line bg-panel p-3 transition hover:border-cyan sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs uppercase tracking-wider text-cyan">
                    {texts.kind(report)} · {texts.date(report)}
                  </span>
                  <span className="text-base text-foreground">{texts.title(report)}</span>
                </span>
                <ReportLegends legends={report.winner} images />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
