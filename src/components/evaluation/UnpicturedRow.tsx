import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import { marketAmount } from "@/lib/cards/sort";
import type { PrintingDTO } from "@/lib/types";
import { printingLabel } from "./printing-label";

/** Carte du lot sans photo : ligne courte, une extension entière en compte plus de cent. */
export function UnpicturedRow({
  printing,
  title,
  notOwned,
  onOpen,
  onRemove,
}: {
  printing: PrintingDTO;
  title: string;
  /** Tirage absent de la collection. */
  notOwned: boolean;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations("evaluation");
  const fmt = useDisplayFormat();
  const market = marketAmount(printing);
  return (
    <li className="flex items-center gap-2 border-t border-line/60 p-2 first:border-t-0">
      <button type="button" onClick={onOpen} aria-label={t("openCard", { name: title })} className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-cyan">
        {printing.imagePath ? (
          <CardImage src={printing.imagePath} alt="" className="h-14 w-10 shrink-0 bg-black object-contain" loading="lazy" />
        ) : (
          <span className="block h-14 w-10 shrink-0 bg-black" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-sm">{title}</span>
          <span className="block font-mono text-xs text-muted">{printingLabel(printing)}</span>
          {notOwned ? <span className="block text-xs text-cyan">{t("notOwnedBadge")}</span> : null}
        </span>
        <span className="shrink-0 font-mono text-sm tabular-nums">
          {market != null && market > 0 ? fmt.money(market) : <span className="text-muted">{t("noPrice")}</span>}
        </span>
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={t("remove", { name: title })}
        className="grid size-10 shrink-0 place-items-center border border-line text-muted hover:border-danger hover:text-danger"
      >
        <span aria-hidden="true">✕</span>
      </button>
    </li>
  );
}
