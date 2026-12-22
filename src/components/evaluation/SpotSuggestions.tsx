import { useTranslations } from "next-intl";
import type { CardDTO } from "@/lib/types";
import { PrintingList } from "./PrintingList";
import type { SpotSuggestion } from "./use-evaluation";

export type SpotState = { status: "searching" } | ({ status: "found" } & SpotSuggestion) | { status: "failed" };

/** Au-delà, les propositions ne ressemblent plus assez à la carte pour aider. */
const MAX_SUGGESTIONS = 6;

/** Carte touchée sur la photo, en gros, et les cartes du catalogue qui lui ressemblent. */
export function SpotSuggestions({
  state,
  language,
  cardsById,
  onPick,
}: {
  state: SpotState;
  /** Langue du lot : ses tirages passent d'abord. */
  language: string | undefined;
  cardsById: ReadonlyMap<string, CardDTO>;
  onPick: (printingId: string) => void;
}) {
  const t = useTranslations("evaluation");
  if (state.status === "failed") return null;
  if (state.status === "searching") {
    return (
      <p role="status" className="text-sm text-cyan">
        {t("searching")}
      </p>
    );
  }
  const inLanguage = state.printings.filter((printing) => printing.language === language);
  const printings = [...inLanguage, ...state.printings.filter((printing) => printing.language !== language)].slice(0, MAX_SUGGESTIONS);
  return (
    <div className="flex items-start gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- morceau de photo local (blob:) */}
      <img src={state.cropUrl} alt={t("onPhoto")} className="sticky top-0 h-44 w-auto max-w-32 shrink-0 object-contain" />
      <div className="min-w-0 flex-1">
        <p role="status" className="mb-1 text-sm font-semibold">
          {printings.length > 0 ? t("suggestions") : t("noSuggestion")}
        </p>
        <PrintingList printings={printings} cardsById={cardsById} onPick={onPick} />
      </div>
    </div>
  );
}
