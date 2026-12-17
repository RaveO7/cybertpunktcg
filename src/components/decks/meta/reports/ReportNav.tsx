import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import type { MetaReportLink } from "@/lib/meta-decks/reports";

const reportHref = (slug: string) => ({ pathname: "/decks/meta/rapports/[slug]" as const, params: { slug } });

/** Rapport précédent et suivant du même type, index des rapports et page source. */
export async function ReportNav({
  locale,
  previous,
  next,
  sourceUrl,
  titleOf,
}: {
  locale: Locale;
  previous: MetaReportLink | null;
  next: MetaReportLink | null;
  sourceUrl: string;
  titleOf: (report: MetaReportLink) => string;
}) {
  const t = await getTranslations({ locale, namespace: "decks" });
  const linkClass = "flex flex-col gap-0.5 border border-line bg-panel p-3 transition hover:border-cyan";
  return (
    <nav className="flex flex-col gap-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {previous ? (
          <Link href={reportHref(previous.slug)} className={linkClass} rel="prev">
            <span className="text-xs text-muted">← {t("reports.previous")}</span>
            <span className="text-sm text-foreground">{titleOf(previous)}</span>
          </Link>
        ) : (
          <span className="hidden sm:block" />
        )}
        {next ? (
          <Link href={reportHref(next.slug)} className={`${linkClass} sm:items-end sm:text-right`} rel="next">
            <span className="text-xs text-muted">{t("reports.next")} →</span>
            <span className="text-sm text-foreground">{titleOf(next)}</span>
          </Link>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <Link href="/decks/meta/rapports" className="text-cyan underline-offset-2 hover:underline">
          {t("reports.all")}
        </Link>
        <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="text-muted underline-offset-2 hover:text-foreground hover:underline">
          {t("meta.source")}
        </a>
      </div>
    </nav>
  );
}
