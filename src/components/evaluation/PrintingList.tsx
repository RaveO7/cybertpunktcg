import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { printingTitle } from "@/lib/cards/printings";
import type { CardDTO, PrintingDTO } from "@/lib/types";
import { printingLabel } from "./printing-label";

/** Tirages à choisir, avec leur image. */
export function PrintingList({
  printings,
  cardsById,
  onPick,
}: {
  printings: PrintingDTO[];
  cardsById: ReadonlyMap<string, CardDTO>;
  onPick: (printingId: string) => void;
}) {
  const t = useTranslations("evaluation");
  return (
    <ul className="flex flex-col">
      {printings.map((printing) => {
        const name = printingTitle(cardsById.get(printing.cardId), printing);
        const detail = printingLabel(printing);
        return (
          <li key={printing.id} className="border-t border-line/50 first:border-t-0">
            <button
              type="button"
              onClick={() => onPick(printing.id)}
              aria-label={t("pick", { name, detail })}
              className="flex w-full items-center gap-3 py-2 text-left hover:bg-panel-2"
            >
              {printing.imagePath ? <CardImage src={printing.imagePath} alt="" className="h-20 w-14 shrink-0 bg-black object-contain" loading="lazy" /> : null}
              <span className="min-w-0 flex-1">
                <span className="block text-sm">{name}</span>
                <span className="block font-mono text-xs text-muted">{detail}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
