import type { DeckEntry } from "@/lib/deck-rules";
import type { MetaDeckDTO } from "./read";

const entries = (lines: MetaDeckDTO["cards"]): DeckEntry[] => lines.map(({ cardId, quantity }) => ({ cardId, quantity }));

/** Deck créé par « Copier » : nom de l'archétype (ses Legends), deck et sideboard, cartes connues du catalogue seulement. */
export function metaDeckCopy(deck: MetaDeckDTO, fallbackName: string): { name: string; cards: DeckEntry[]; sideboard: DeckEntry[] } {
  return {
    name: deck.legends.map((legend) => legend.name).join(" / ").slice(0, 60) || fallbackName,
    cards: entries(deck.cards),
    sideboard: entries(deck.sideboard),
  };
}
