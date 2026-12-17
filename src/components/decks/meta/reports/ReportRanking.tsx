import { getTranslations } from "next-intl/server";
import { AppearanceStats } from "@/components/decks/meta/AppearanceStats";
import { ReportLegends } from "@/components/decks/meta/reports/ReportLegends";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import type { ReportRow } from "@/lib/meta-decks/report-summary";

/** Classement d'un rapport : place, Legends du deck, statistiques publiées, lien vers la page du deck. */
export async function ReportRanking({ locale, rows }: { locale: Locale; rows: ReportRow[] }) {
  const t = await getTranslations({ locale, namespace: "decks" });
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg text-cyan">{t("reports.ranking")}</h2>
      <ol className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={`${row.placement}-${row.deckId}`} className="flex flex-col gap-2 border border-line bg-panel p-3 sm:flex-row sm:items-center sm:gap-4">
            <span className="w-12 shrink-0 text-xl font-semibold text-yellow">{t("meta.placement", { n: row.placement })}</span>
            <div className="min-w-0 flex-1">
              <ReportLegends legends={row.legends} images />
              {row.stats ? (
                <p className="mt-1 text-xs text-muted">
                  <AppearanceStats stats={row.stats} />
                </p>
              ) : null}
            </div>
            <Link href={{ pathname: "/decks/meta/[id]", params: { id: row.deckId } }} className="shrink-0 text-sm text-cyan underline-offset-2 hover:underline">
              {t("reports.viewDeck")}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
