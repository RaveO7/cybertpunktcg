import type { CardDTO } from "@/lib/types";

/** Valeurs de RAM présentes parmi les cartes, triées : les choix du filtre RAM de l'éditeur de deck. */
export function ramValues(cards: Pick<CardDTO, "ram">[]) {
  return [...new Set(cards.flatMap((card) => (card.ram == null ? [] : [card.ram])))].sort((a, b) => a - b);
}

/** Aucune valeur choisie : toutes les cartes ; sinon, seulement celles dont la RAM est l'une des valeurs choisies. */
export function matchesRam(card: Pick<CardDTO, "ram">, rams: number[]) {
  return rams.length === 0 || (card.ram != null && rams.includes(card.ram));
}
