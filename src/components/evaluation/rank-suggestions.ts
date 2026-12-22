import type { PrintingDTO } from "@/lib/types";

/** Au-delà, les propositions ne ressemblent plus assez à la carte pour aider. */
const MAX_SUGGESTIONS = 6;

/**
 * Cartes de la plus probable à la moins probable (`printings` : la plus ressemblante d'abord). Les tirages d'une même
 * carte se suivent, ceux de la langue du lot en premier : sur une photo floue, la langue ne se lit pas.
 */
export function rankSuggestions(printings: PrintingDTO[], language: string | undefined): PrintingDTO[] {
  // Pas de Map.groupBy : absent de Node 20 (tests) et des navigateurs antérieurs à 2024.
  const byCard = new Map<PrintingDTO["cardId"], PrintingDTO[]>();
  for (const printing of printings) byCard.set(printing.cardId, [...(byCard.get(printing.cardId) ?? []), printing]);
  return [...byCard.values()]
    .flatMap((same) => [...same.filter((printing) => printing.language === language), ...same.filter((printing) => printing.language !== language)])
    .slice(0, MAX_SUGGESTIONS);
}
