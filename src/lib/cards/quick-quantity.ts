import { lineDate, lineNotes, linePrice } from "@/lib/collection-line";
import type { CollectionItemDTO } from "@/lib/types";

export type LineRemoval = { line: CollectionItemDTO; count: number };

/** Exemplaire sans prix, date ni notes : interchangeable, il se retire sans rien perdre. */
export function isPlainLine(line: CollectionItemDTO) {
  return linePrice(line.purchasePrice) == null && lineDate(line.purchasedAt) == null && lineNotes(line.notes) == null;
}

/**
 * Lignes d'une carte à diminuer pour en retirer `count` exemplaires depuis la grille : les exemplaires sans détail
 * d'abord (ceux de l'état par défaut en premier), puis la ligne détaillée s'il n'y en a qu'une. `null` : plusieurs
 * lignes détaillées possibles (prix ou dates différents) ou pas assez d'exemplaires, c'est à l'utilisateur de choisir.
 */
export function planRemoval(lines: CollectionItemDTO[], conditionCode: string, count: number): LineRemoval[] | null {
  const plain = lines.filter(isPlainLine);
  const detailed = lines.filter((line) => !isPlainLine(line));
  const ordered = [
    ...plain.filter((line) => line.conditionCode === conditionCode),
    ...plain.filter((line) => line.conditionCode !== conditionCode),
    ...(detailed.length === 1 ? detailed : []),
  ];
  const removals: LineRemoval[] = [];
  let left = count;
  for (const line of ordered) {
    if (left === 0) break;
    const taken = Math.min(left, line.quantity);
    removals.push({ line, count: taken });
    left -= taken;
  }
  return left === 0 ? removals : null;
}
