import type { PrintingDTO } from "@/lib/types";

/** Au-delà, les propositions ne ressemblent plus assez à la carte pour aider. */
const MAX_SUGGESTIONS = 6;

/**
 * Cartes de la plus probable à la moins probable (`printings` : la plus ressemblante d'abord). Les tirages d'une même
 * carte se suivent, ceux de la langue du lot en premier : sur une photo floue, la langue ne se lit pas.
 */
export function rankSuggestions(printings: PrintingDTO[], language: string | undefined): PrintingDTO[] {
  const byCard = Map.groupBy(printings, ({ cardId }) => cardId);
  return [...byCard.values()]
    .flatMap((same) => [...same.filter((printing) => printing.language === language), ...same.filter((printing) => printing.language !== language)])
    .slice(0, MAX_SUGGESTIONS);
}
