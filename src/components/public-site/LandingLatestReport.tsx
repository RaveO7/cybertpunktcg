// Encart « Dernier rapport du méta » de l'accueil : le contenu le plus récent du site, renouvelé à chaque
// import, mis en avant pour les visiteurs et pour les robots (lien direct vers la page du rapport).

import { getTranslations } from "next-intl/server";
import { ReportLegends } from "@/components/decks/meta/reports/ReportLegends";
import { reportTexts } from "@/components/decks/meta/reports/report-pages";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { cardLanguage } from "@/lib/cards/default-printing";
import { listMetaReports } from "@/lib/meta-decks/reports";
import { prisma } from "@/lib/prisma";

export async function LandingLatestReport({ locale, index }: { locale: Locale; index: string }) {
  const [t, texts, [report]] = await Promise.all([
    getTranslations({ locale, namespace: "landing" }),
    reportTexts(locale),
    listMetaReports(prisma, cardLanguage(locale), 1),
  ]);
  // Aucun rapport importé (base neuve) : pas d'encart vide.
  if (!report) return null;
  return (
    <section className="relative border-t border-line py-16">
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-3 sm:px-4">
        <div className="flex flex-col gap-3">
          <p className="cp-index">
            {index}
            {t("reportLabel")}
          </p>
          <h2 className="font-display text-3xl font-bold uppercase tracking-wide text-yellow sm:text-4xl">{t("reportTitle")}</h2>
          <p className="max-w-2xl text-sm text-muted">{t("reportBody")}</p>
        </div>
        <Link
          href={{ pathname: "/decks/meta/rapports/[slug]", params: { slug: report.slug } }}
          className="flex flex-col gap-3 border border-line bg-panel p-4 transition hover:border-cyan sm:flex-row sm:items-center sm:justify-between sm:gap-6"
        >
          <span className="flex min-w-0 flex-col gap-1">
            <span className="text-xs uppercase tracking-wider text-cyan">
              {texts.kind(report)} · {texts.date(report)}
            </span>
            <span className="text-lg text-foreground">{texts.title(report)}</span>
            <span className="text-sm text-muted">{texts.t("reports.decks", { n: report.decks })}</span>
          </span>
          <span className="flex flex-col gap-2 sm:items-end">
            <ReportLegends legends={report.winner} images />
            <span className="text-sm text-cyan">{t("reportOpen")}</span>
          </span>
        </Link>
        <Link href="/decks/meta/rapports" className="self-start text-sm text-cyan underline-offset-4 hover:underline">
          {t("reportAll")}
        </Link>
      </div>
    </section>
  );
}
