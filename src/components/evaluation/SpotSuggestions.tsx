import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { printingTitle } from "@/lib/cards/printings";
import type { CardDTO } from "@/lib/types";
import { printingLabel } from "./printing-label";
import { PrintingList } from "./PrintingList";
import { rankSuggestions } from "./rank-suggestions";
import type { SpotSuggestion } from "./use-evaluation";

/** « unplaced » : cadre posé par le bouton d'ajout, pas encore mis sur une carte. */
export type SpotState = { status: "unplaced" } | { status: "searching" } | ({ status: "found" } & SpotSuggestion) | { status: "failed" };

/** Carte touchée sur la photo, en gros, à côté de la carte la plus probable ; les autres possibilités dessous. */
export function SpotSuggestions({
  state,
  language,
  cardsById,
  onPick,
}: {
  state: SpotState;
  /** Langue du lot. */
  language: string | undefined;
  cardsById: ReadonlyMap<string, CardDTO>;
  onPick: (printingId: string) => void;
}) {
  const t = useTranslations("evaluation");
  if (state.status === "failed" || state.status === "unplaced") return null;
  if (state.status === "searching") {
    return (
      <p role="status" className="text-sm text-cyan">
        {t("searching")}
      </p>
    );
  }
  const [best, ...others] = rankSuggestions(state.printings, language);
  // eslint-disable-next-line @next/next/no-img-element -- morceau de photo local (blob:)
  const crop = <img src={state.cropUrl} alt={t("onPhoto")} className="h-48 w-full object-contain" />;
  if (!best) {
    return (
      <div className="flex items-center gap-4">
        <div className="w-32 shrink-0">{crop}</div>
        <p role="status" className="text-sm font-semibold">
          {t("noSuggestion")}
        </p>
      </div>
    );
  }
  const name = printingTitle(cardsById.get(best.cardId), best);
  const detail = printingLabel(best);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 text-center text-xs text-muted">
        <figure>
          {crop}
          <figcaption className="mt-1">{t("onPhoto")}</figcaption>
        </figure>
        <figure>
          {best.imagePath ? <CardImage src={best.imagePath} alt="" className="h-48 w-full object-contain" /> : null}
          <figcaption className="mt-1">{t("mostLikely")}</figcaption>
        </figure>
      </div>
      <p role="status">
        <span className="block font-semibold">{name}</span>
        <span className="block font-mono text-xs text-muted">{detail}</span>
      </p>
      <button
        type="button"
        onClick={() => onPick(best.id)}
        aria-label={t("pick", { name, detail })}
        className="h-12 bg-yellow text-sm font-semibold text-black hover:brightness-110"
      >
        {t("confirm")}
      </button>
      {others.length > 0 ? (
        <div>
          <p className="mb-1 text-sm font-semibold">{t("suggestions")}</p>
          <PrintingList printings={others} cardsById={cardsById} onPick={onPick} />
        </div>
      ) : null}
    </div>
  );
}
