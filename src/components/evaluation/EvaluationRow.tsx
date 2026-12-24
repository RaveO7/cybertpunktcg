import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import { TrendBadge } from "@/components/TrendBadge";
import { priceMovement } from "@/lib/cards/pricing";
import { marketAmount } from "@/lib/cards/sort";
import { printingLabel } from "./printing-label";
import type { EvaluatedCard } from "./use-evaluation";

/** Carte du lot : se retire ici, mais se corrige sur la photo en grand, à côté de ce qu'on compare. */
export function EvaluationRow({
  card: { number, printing, uncertain, cropUrl },
  title,
  notOwned,
  onOpen,
  onCompare,
  onRemove,
}: {
  card: EvaluatedCard;
  title: string;
  /** Tirage absent de la collection. */
  notOwned: boolean;
  onOpen: () => void;
  onCompare: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations("evaluation");
  const fmt = useDisplayFormat();
  const market = marketAmount(printing);
  const previous = printing.previousMarketPrice ? Number(printing.previousMarketPrice) : null;
  const movement = priceMovement(market, previous);

  return (
    <li className="flex gap-2 border-t border-line/60 p-3 first:border-t-0">
      {cropUrl ? (
        // Raccourci au toucher du bouton « Comparer » : hors du parcours clavier et lecteur d'écran.
        <button type="button" onClick={onCompare} tabIndex={-1} aria-hidden="true" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- morceau de photo local (blob:) */}
          <img src={cropUrl} alt="" className="h-20 w-14 bg-black object-contain" />
        </button>
      ) : null}
      <button type="button" onClick={onOpen} aria-label={t("openCard", { name: title })} className="shrink-0">
        {printing.imagePath ? (
          <CardImage src={printing.imagePath} alt="" className="h-20 w-14 bg-black object-contain" loading="lazy" />
        ) : (
          <span className="block h-20 w-14 bg-black" />
        )}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-start gap-2">
          <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left hover:text-cyan">
            {/* Même pastille que sur la photo : ce n'est pas un rang dans la liste, qui peut être triée autrement. */}
            <span className="mr-1.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-black px-1 font-mono text-xs text-white">{number}</span>
            {title}
          </button>
          <span className="shrink-0 text-right font-mono text-base tabular-nums">
            {market != null && market > 0 ? fmt.money(market) : <span className="text-sm text-muted">{t("noPrice")}</span>}
            {movement === "up" || movement === "down" ? (
              <span className="block text-xs">
                <TrendBadge delta={movement} amount={(market ?? 0) - (previous ?? 0)} />
              </span>
            ) : null}
          </span>
        </div>
        <p className="font-mono text-xs text-muted">{printingLabel(printing)}</p>
        {notOwned ? <p className="text-xs text-cyan">{t("notOwnedBadge")}</p> : null}
        {uncertain ? <p className="text-xs text-yellow">{t("check")}</p> : null}
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={onCompare} aria-label={t("compare", { name: title })} className="min-h-11 text-sm text-cyan hover:underline">
            {t("compareShort")}
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label={t("remove", { name: title })}
            className="grid size-10 shrink-0 place-items-center border border-line text-muted hover:border-danger hover:text-danger"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
      </div>
    </li>
  );
}
