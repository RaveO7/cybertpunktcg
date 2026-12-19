"use client";

import { useLocale, useTranslations } from "next-intl";
import { intlLocale } from "@/i18n/config";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import { useCollection } from "@/components/CollectionProvider";
import { profitClass } from "@/components/investment/ui";
import { useSealedOpenings } from "@/components/sealed-opening/use-sealed-openings";
import { printingTitle } from "@/lib/cards/printings";
import { openingBalance, type OpeningBalance } from "@/lib/sealed-opening/value";
import type { SealedOpeningDTO } from "@/lib/types";

type JournalRow = { opening: SealedOpeningDTO; title: string; dateLabel: string; copies: number; balance: OpeningBalance };

/** Journal des ouvertures (page Investissement) : coût, valeur actuelle des cartes obtenues et écart. */
export function OpeningsJournal() {
  const t = useTranslations("sealed");
  const fmt = useDisplayFormat();
  const locale = intlLocale(useLocale());
  const { catalog } = useCollection();
  const { openings, error, retry } = useSealedOpenings();

  if (error) {
    return (
      <p className="flex flex-wrap items-center gap-3 text-sm text-danger" role="alert">
        {t("loadFailed")}
        <button type="button" className="border border-line px-3 py-1.5 text-foreground hover:border-cyan" onClick={retry}>
          {t("retry")}
        </button>
      </p>
    );
  }
  if (!catalog || !openings || openings.length === 0) return null;

  const printingsById = new Map(catalog.printings.map((printing) => [printing.id, printing]));
  const cardsById = new Map(catalog.cards.map((card) => [card.id, card]));
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const rows: JournalRow[] = openings.map((opening) => {
    const printing = printingsById.get(opening.printingId);
    const card = printing ? cardsById.get(printing.cardId) : undefined;
    return {
      opening,
      title: printing && card ? printingTitle(card, printing) : opening.printingId,
      dateLabel: dateFormat.format(new Date(`${opening.openedAt}T00:00:00.000Z`)),
      copies: opening.cards.reduce((sum, entry) => sum + entry.quantity, 0),
      balance: openingBalance({ ...opening, currency: opening.costCurrency }, (printingId) => printingsById.get(printingId)?.marketPrice, {
        currency: fmt.currency,
        rates: catalog.exchangeRates ?? [],
        day: opening.openedAt,
      }),
    };
  });
  const money = (amount: number | null, currency?: string | null) => (amount == null ? "—" : fmt.money(amount, currency ?? undefined));
  const gap = (balance: OpeningBalance) =>
    balance.gap == null ? "—" : `${balance.gap > 0 ? "+" : balance.gap < 0 ? "−" : ""}${fmt.money(Math.abs(balance.gap))}`;
  const unpriced = (balance: OpeningBalance) =>
    balance.unpricedCopies > 0 ? <span className="block text-xs text-muted">{t("unpriced", { count: balance.unpricedCopies })}</span> : null;

  return (
    <section className="hud-panel overflow-hidden" aria-labelledby="openings-journal-title">
      <div className="border-b border-cyan/15 px-4 py-3 sm:px-5">
        <h2 id="openings-journal-title" className="hud-label text-cyan">
          {t("journalTitle")}
        </h2>
        <p className="mt-1 text-xs text-muted">{t("journalHint")}</p>
        <p className="mt-0.5 text-xs text-muted">{t("sealedScopeHint")}</p>
      </div>

      <table className="hidden w-full text-sm md:table">
        <thead>
          <tr className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
            <th scope="col" className="px-5 py-2 text-left font-normal">{t("date")}</th>
            <th scope="col" className="px-3 py-2 text-left font-normal">{t("product")}</th>
            <th scope="col" className="px-3 py-2 text-right font-normal">{t("cost")}</th>
            <th scope="col" className="px-3 py-2 text-right font-normal">{t("value")}</th>
            <th scope="col" className="px-5 py-2 text-right font-normal">{t("gap")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ opening, title, dateLabel, copies, balance }) => (
            <tr key={opening.id} className="border-t border-line/50">
              <td className="px-5 py-2.5 whitespace-nowrap text-muted">{dateLabel}</td>
              <td className="px-3 py-2.5">
                {title}
                <span className="block text-xs text-muted">{t("cardsCount", { count: copies })}</span>
              </td>
              <td className="px-3 py-2.5 text-right font-mono">{money(balance.cost, balance.currency)}</td>
              <td className="px-3 py-2.5 text-right font-mono">
                {money(balance.value)}
                {unpriced(balance)}
              </td>
              <td className={`px-5 py-2.5 text-right font-mono ${profitClass(balance.gap)}`}>{gap(balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="flex flex-col md:hidden">
        {rows.map(({ opening, title, dateLabel, copies, balance }) => (
          <li key={opening.id} className="border-t border-line/50 px-4 py-3 first:border-t-0">
            <p className="text-sm">{title}</p>
            <p className="text-xs text-muted">
              {dateLabel} · {t("cardsCount", { count: copies })}
            </p>
            <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-muted">{t("cost")}</dt>
                <dd className="font-mono text-sm">{money(balance.cost, balance.currency)}</dd>
              </div>
              <div>
                <dt className="text-muted">{t("value")}</dt>
                <dd className="font-mono text-sm">
                  {money(balance.value)}
                  {unpriced(balance)}
                </dd>
              </div>
              <div className="text-right">
                <dt className="text-muted">{t("gap")}</dt>
                <dd className={`font-mono text-sm ${profitClass(balance.gap)}`}>{gap(balance)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}
