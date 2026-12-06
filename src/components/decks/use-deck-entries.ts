"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { DECK_RULES, analyzeDeck, copiesByCard, isLegend, maxCopies, type DeckEntry } from "@/lib/deck-rules";
import type { CardDTO, DeckDTO } from "@/lib/types";

type Lists = { cards: DeckEntry[]; sideboard: DeckEntry[] };

const withQuantity = (list: DeckEntry[], cardId: string, quantity: number) => {
  const rest = list.filter((entry) => entry.cardId !== cardId);
  return quantity > 0 ? [...rest, { cardId, quantity }] : rest;
};

/**
 * Cartes du deck et du sideboard en cours d'édition, leur analyse et les raisons de refuser un exemplaire
 * de plus. Chaque modification part avec les deux listes, pour que le total par carte reste cohérent.
 */
export function useDeckEntries(deck: DeckDTO, cardsById: Map<string, CardDTO>, save: (lists: Lists) => void) {
  const t = useTranslations();
  const [lists, setLists] = useState<Lists>({ cards: deck.cards, sideboard: deck.sideboard });
  const analysis = useMemo(() => analyzeDeck(lists.cards, cardsById, lists.sideboard), [lists, cardsById]);
  const quantities = useMemo(() => new Map(lists.cards.map((entry) => [entry.cardId, entry.quantity])), [lists.cards]);
  const sideQuantities = useMemo(() => new Map(lists.sideboard.map((entry) => [entry.cardId, entry.quantity])), [lists.sideboard]);
  const totals = useMemo(() => copiesByCard(lists.cards, lists.sideboard), [lists]);

  function replace(next: Lists) {
    setLists(next);
    save(next);
  }

  /** Pourquoi une carte de plus dans le deck est refusée (copies max, 3 Legends aux noms différents), ou null. */
  function blockReason(card: CardDTO) {
    if ((totals.get(card.id) ?? 0) >= maxCopies(card)) return isLegend(card) ? t("decks.reasonLegendCopy") : t("decks.reasonCopies");
    if (!isLegend(card)) return null;
    if (analysis.legendCount >= DECK_RULES.legends) return t("decks.reasonLegendFull");
    return analysis.legends.some((line) => line.card.name === card.name) ? t("decks.reasonLegendName", { name: card.name }) : null;
  }

  /** Pourquoi une carte de plus dans le sideboard est refusée (Legend, sideboard plein, copies max), ou null. */
  function sideboardBlockReason(card: CardDTO) {
    if (isLegend(card)) return t("decks.reasonSideboardLegend");
    if (analysis.sideboardCount >= DECK_RULES.sideboard) return t("decks.reasonSideboardFull", { max: DECK_RULES.sideboard });
    return (totals.get(card.id) ?? 0) >= DECK_RULES.maxCopies ? t("decks.reasonCopies") : null;
  }

  return {
    cards: lists.cards,
    sideboard: lists.sideboard,
    analysis,
    quantities,
    sideQuantities,
    replace,
    setQuantity: (cardId: string, quantity: number) => replace({ ...lists, cards: withQuantity(lists.cards, cardId, quantity) }),
    setSideboardQuantity: (cardId: string, quantity: number) =>
      replace({ ...lists, sideboard: withQuantity(lists.sideboard, cardId, quantity) }),
    blockReason,
    sideboardBlockReason,
  };
}
