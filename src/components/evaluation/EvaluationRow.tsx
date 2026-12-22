import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import { TrendBadge } from "@/components/TrendBadge";
import { priceMovement } from "@/lib/cards/pricing";
import { marketAmount } from "@/lib/cards/sort";
import type { PrintingDTO } from "@/lib/types";
import type { EvaluatedCard } from "./use-evaluation";

const printingLabel = (printing: PrintingDTO) => `${printing.language.toUpperCase()} · #${printing.collectorNumber} · ${printing.setName}`;

export function EvaluationRow({
  card: { number, printing, uncertain, cropUrl },
  title,
  siblings,
  onOpen,
  onCompare,
  onChoose,
  onRemove,
}: {
  card: EvaluatedCard;
  title: string;
  siblings: PrintingDTO[];
  onOpen: () => void;
  onCompare: () => void;
  onChoose: (printingId: string) => void;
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
        <button type="button" onClick={onCompare} aria-label={t("compare", { name: title })} className="shrink-0">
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
            <span className="font-mono text-xs text-cyan">{number}. </span>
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
        <div className="flex items-center gap-2">
          <select
            aria-label={t("version", { name: title })}
            value={printing.id}
            onChange={(event) => onChoose(event.target.value)}
            className="h-10 min-w-0 flex-1 border border-line-field bg-background px-2 text-sm outline-none focus:border-cyan"
          >
            {[printing, ...siblings].map((entry) => (
              <option key={entry.id} value={entry.id}>
                {printingLabel(entry)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onRemove}
            aria-label={t("remove", { name: title })}
            className="grid size-10 shrink-0 place-items-center border border-line text-muted hover:border-danger hover:text-danger"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        {uncertain ? <p className="text-xs text-yellow">{t("check")}</p> : null}
      </div>
    </li>
  );
}
