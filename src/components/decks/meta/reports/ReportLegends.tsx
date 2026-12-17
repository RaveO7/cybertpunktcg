import { CardImage } from "@/components/CardImage";
import { colorDotClass } from "@/components/card-color";
import type { ReportLegend } from "@/lib/meta-decks/report-summary";

/** Legends d'un deck ou d'un archétype : visuels recadrés (optionnels) et noms avec pastille de couleur. */
export function ReportLegends({ legends, images = false }: { legends: ReportLegend[]; images?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {images ? (
        <div className="grid w-28 shrink-0 grid-cols-3 gap-1 sm:w-36" aria-hidden="true">
          {legends.map((legend) =>
            legend.imagePath ? (
              <CardImage key={legend.cardId} src={legend.imagePath} alt="" loading="lazy" sizes="48px" className="aspect-[63/88] w-full rounded bg-black object-cover object-top" />
            ) : (
              <span key={legend.cardId} className="aspect-[63/88] w-full rounded border border-dashed border-line" />
            ),
          )}
        </div>
      ) : null}
      <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm text-foreground">
        {legends.length === 0 ? "—" : null}
        {legends.map((legend) => (
          <span key={legend.cardId} className="inline-flex items-center gap-1">
            <span className={`h-2 w-2 rounded-full ${colorDotClass(legend.color)}`} aria-hidden="true" />
            {legend.name}
          </span>
        ))}
      </span>
    </div>
  );
}
