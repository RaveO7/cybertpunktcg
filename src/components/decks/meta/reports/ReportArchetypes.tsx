import { getTranslations } from "next-intl/server";
import { ReportLegends } from "@/components/decks/meta/reports/ReportLegends";
import type { Locale } from "@/i18n/config";
import type { Archetype } from "@/lib/meta-decks/report-summary";

/** Archétypes représentés : trio de Legends, nombre de decks et meilleure place. */
export async function ReportArchetypes({ locale, archetypes }: { locale: Locale; archetypes: Archetype[] }) {
  const t = await getTranslations({ locale, namespace: "decks" });
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg text-cyan">{t("reports.archetypes")}</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {archetypes.map((archetype) => (
          <li key={archetype.key} className="flex flex-col gap-1 border border-line bg-panel p-3">
            <ReportLegends legends={archetype.legends} />
            <span className="text-xs text-muted">
              {t("reports.archetypeLine", { decks: archetype.decks, best: t("meta.placement", { n: archetype.bestPlacement }) })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
