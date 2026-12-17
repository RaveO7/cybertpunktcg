import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { localizedPath } from "@/i18n/paths";
import type { TopCard } from "@/lib/meta-decks/report-summary";

/** Cartes les plus jouées du classement, chacune liée à sa fiche publique. */
export async function ReportTopCards({ locale, cards }: { locale: Locale; cards: TopCard[] }) {
  if (cards.length === 0) return null;
  const t = await getTranslations({ locale, namespace: "decks" });
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg text-cyan">{t("reports.topCards")}</h2>
      <ol className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {cards.map((card) => (
          <li key={card.cardId} className="flex items-baseline justify-between gap-3 border-b border-line/60 py-1.5 text-sm">
            <Link href={localizedPath("card", locale, { slug: card.slug })} className="min-w-0 truncate text-foreground hover:text-cyan">
              {card.name}
            </Link>
            <span className="shrink-0 text-xs text-muted">{t("reports.topCardLine", { decks: card.decks, avg: card.averageCopies })}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
