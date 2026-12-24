import { quadCenter } from "./geometry";
import type { DetectedCard } from "./recognize";

/** Ordre de lecture : rangée par rangée, de gauche à droite. */
export function inReadingOrder<Card extends DetectedCard>(cards: Card[]): Card[] {
  const placed = cards.map((card) => ({ card, center: quadCenter(card.quad) })).sort((a, b) => a.center.y - b.center.y);
  const rows: (typeof placed)[] = [];
  for (const entry of placed) {
    const row = rows.at(-1);
    const halfHeight = Math.abs(entry.card.quad[2].y - entry.card.quad[0].y) / 2;
    if (row && entry.center.y - row[0].center.y < halfHeight) row.push(entry);
    else rows.push([entry]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.center.x - b.center.x).map(({ card }) => card));
}
