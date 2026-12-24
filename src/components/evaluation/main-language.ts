import type { EvaluatedCard } from "./use-evaluation";

/** Langue la plus fréquente du lot. */
export function mainLanguage(cards: EvaluatedCard[]): string | undefined {
  const counts = new Map<string, number>();
  for (const { printing } of cards) counts.set(printing.language, (counts.get(printing.language) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}
