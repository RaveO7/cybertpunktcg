import { getTranslations } from "next-intl/server";
import { ReportLegends } from "@/components/decks/meta/reports/ReportLegends";
import type { Locale } from "@/i18n/config";
import type { ArchetypeEvolution } from "@/lib/meta-decks/report-summary";

/** Évolution des archétypes depuis le rapport précédent du même type. */
export async function ReportEvolution({ locale, previous, evolution }: { locale: Locale; previous: string; evolution: ArchetypeEvolution }) {
  const t = await getTranslations({ locale, namespace: "decks" });
  const place = (n: number) => t("meta.placement", { n });
  const { entered, left, moved } = evolution;
  const groups = [
    { title: t("reports.entered"), items: entered.map((archetype) => ({ key: archetype.key, legends: archetype.legends, note: place(archetype.bestPlacement) })) },
    { title: t("reports.left"), items: left.map((archetype) => ({ key: archetype.key, legends: archetype.legends, note: null })) },
    {
      title: t("reports.moved"),
      items: moved.map(({ archetype, from, to }) => ({
        key: archetype.key,
        legends: archetype.legends,
        note: t(to < from ? "reports.up" : "reports.down", { from: place(from), to: place(to) }),
      })),
    },
  ].filter((group) => group.items.length > 0);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg text-cyan">{t("reports.evolution", { previous })}</h2>
      {groups.length === 0 ? <p className="text-sm text-muted">{t("reports.unchanged")}</p> : null}
      {groups.map((group) => (
        <div key={group.title} className="flex flex-col gap-1.5">
          <h3 className="text-sm font-semibold text-foreground">{group.title}</h3>
          <ul className="flex flex-col gap-1.5">
            {group.items.map((item) => (
              <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 border border-line bg-panel px-3 py-2">
                <ReportLegends legends={item.legends} />
                {item.note ? <span className="text-xs text-muted">{item.note}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
