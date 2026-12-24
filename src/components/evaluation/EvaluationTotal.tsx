import { useTranslations } from "next-intl";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import { printingsPriceTotal } from "@/lib/cards/pricing";
import type { PrintingDTO } from "@/lib/types";

/** Prix du lot ; « final » seulement quand toutes les photos sont analysées et toutes les cartes identifiées. */
export function EvaluationTotal({
  printings,
  notOwned,
  analysing,
  missedCards,
  missedPhotos,
}: {
  printings: PrintingDTO[];
  /** Tirages du lot absents de la collection, un exemplaire chacun. */
  notOwned: PrintingDTO[];
  analysing: boolean;
  /** Cartes vues mais pas encore identifiées. */
  missedCards: number;
  /** Photos en échec ou en attente de réseau. */
  missedPhotos: number;
}) {
  const t = useTranslations("evaluation");
  const fmt = useDisplayFormat();
  const { total, unpriced } = printingsPriceTotal(printings);
  const final = !analysing && missedCards === 0 && missedPhotos === 0;
  return (
    <section className={`border bg-panel p-4 ${final ? "border-cyan" : "border-yellow/50"}`} aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs uppercase tracking-[0.14em] text-muted">{t("total")}</h2>
        <span className={`border px-2 py-0.5 text-xs font-semibold ${final ? "border-cyan text-cyan" : "border-yellow text-yellow"}`}>
          {final ? t("final") : t("provisional")}
        </span>
      </div>
      <p className="mt-1 text-4xl text-yellow tabular-nums">{fmt.money(total)}</p>
      <p className="mt-1 text-sm">{t("count", { n: printings.length })}</p>
      <p className="text-sm text-cyan">{t("notOwned", { n: notOwned.length, price: fmt.money(printingsPriceTotal(notOwned).total) })}</p>
      {analysing ? <p className="text-sm text-yellow">{t("stillCounting")}</p> : null}
      {missedCards > 0 ? <p className="text-sm text-danger">{t("missed", { n: missedCards })}</p> : null}
      {missedPhotos > 0 ? <p className="text-sm text-danger">{t("missedPhotos", { n: missedPhotos })}</p> : null}
      {unpriced > 0 ? <p className="text-sm text-yellow">{t("unpriced", { n: unpriced })}</p> : null}
      <p className="mt-2 text-xs text-muted">{t("disclaimer")}</p>
    </section>
  );
}
