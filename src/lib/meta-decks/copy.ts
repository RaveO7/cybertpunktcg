import type { DeckEntry } from "@/lib/deck-rules";
import type { MetaDeckDTO } from "./read";

/** Deck créé par « Copier » : nom de l'archétype (ses Legends), cartes connues du catalogue seulement. */
export function metaDeckCopy(deck: MetaDeckDTO, fallbackName: string): { name: string; cards: DeckEntry[] } {
  return {
    name: deck.legends.map((legend) => legend.name).join(" / ").slice(0, 60) || fallbackName,
    cards: deck.cards.map(({ cardId, quantity }) => ({ cardId, quantity })),
  };
}
