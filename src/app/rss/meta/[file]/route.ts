import { reportTexts } from "@/components/decks/meta/reports/report-pages";
import { isLocale } from "@/i18n/config";
import { localizedPath } from "@/i18n/paths";
import { cardLanguage } from "@/lib/cards/default-printing";
import { FEED_SIZE, metaReportsFeedPath, renderFeed } from "@/lib/meta-decks/report-feed";
import { listMetaReports } from "@/lib/meta-decks/reports";
import { prisma } from "@/lib/prisma";
import { absoluteUrl } from "@/lib/seo/site";

const CACHE_CONTROL = "public, s-maxage=3600, stale-while-revalidate=86400";

/** Fil RSS des rapports méta d'une langue : /rss/meta/fr.xml (cf. specs/decks/meta-reports). */
export async function GET(_request: Request, { params }: RouteContext<"/rss/meta/[file]">) {
  const { file } = await params;
  const locale = file.endsWith(".xml") ? file.slice(0, -4) : null;
  if (!locale || !isLocale(locale)) return new Response("Not found", { status: 404 });
  const [texts, reports] = await Promise.all([reportTexts(locale), listMetaReports(prisma, cardLanguage(locale), FEED_SIZE)]);
  const xml = renderFeed({
    title: texts.t("reports.rssTitle"),
    description: texts.t("reports.rssDescription"),
    url: absoluteUrl(localizedPath("metaReports", locale)),
    feedUrl: absoluteUrl(metaReportsFeedPath(locale)),
    language: locale,
    items: reports.map((report) => ({
      title: texts.title(report),
      url: absoluteUrl(localizedPath("metaReport", locale, { slug: report.slug })),
      date: report.date,
      description: `${texts.kind(report)} · ${texts.date(report)} · ${texts.t("reports.rssItem", { decks: report.decks, winner: texts.winner(report) })}`,
    })),
  });
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": CACHE_CONTROL } });
}
