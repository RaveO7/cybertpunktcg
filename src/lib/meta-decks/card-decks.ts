// Decks du méta qui jouent une carte, pour sa fiche publique.
import type { PrismaClient } from "@prisma/client";
import { DECK_CARD_SELECT, deckLegends } from "./read";

const SHOWN_DECKS = 3;

export type CardMetaDecks = {
  /** Decks classés qui jouent la carte (deck principal). */
  count: number;
  /** Tous les decks classés. */
  total: number;
  /** Les plus récents : nombre d'exemplaires et dernier classement. */
  decks: { id: string; quantity: number; legends: string[]; event: string; placement: number }[];
};

export async function cardMetaDecks(db: PrismaClient, cardId: string): Promise<CardMetaDecks> {
  const playing = { cards: { some: { cardId, sideboard: false } }, appearances: { some: {} } };
  const [count, total, rows] = await Promise.all([
    db.metaDeck.count({ where: playing }),
    db.metaDeck.count({ where: { appearances: { some: {} } } }),
    db.metaDeck.findMany({
      where: playing,
      orderBy: [{ lastPlacedAt: "desc" }, { appearanceCount: "desc" }, { id: "asc" }],
      take: SHOWN_DECKS,
      select: {
        id: true,
        cards: { where: { sideboard: false, OR: [{ cardId }, { card: { cardType: "Legend" } }] }, select: { cardId: true, quantity: true, card: { select: DECK_CARD_SELECT } } },
        appearances: { orderBy: [{ event: { date: "desc" } }, { placement: "asc" }], take: 1, select: { placement: true, event: { select: { name: true } } } },
      },
    }),
  ]);
  return {
    count,
    total,
    decks: rows.flatMap(({ id, cards, appearances }) =>
      appearances.map(({ placement, event }) => ({
        id,
        quantity: cards.reduce((sum, line) => (line.cardId === cardId ? sum + line.quantity : sum), 0),
        // Noms seuls : la langue des visuels ne compte pas.
        legends: deckLegends(cards.flatMap(({ card }) => (card ? [{ card }] : [])), "en").map(({ name }) => name),
        event: event.name,
        placement,
      })),
    ),
  };
}
