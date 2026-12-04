import type { PrismaClient } from "@prisma/client";
import { loadCardTranslations, localizedRulesText } from "@/i18n/cards";
import type { Locale } from "@/i18n/config";
import { isLegend } from "@/lib/deck-rules";
import { previewImage, type MetaDeckDTO } from "@/lib/meta-decks/read";
import { PRECON_LISTS } from "./lists";

/** Deck préconstruit affiché comme un deck méta (même carte), sans classement. */
export type PreconDeckDTO = MetaDeckDTO & { name: string };

/** Numéro de collection « 010 », « 10 » ou « β010 » → 10 (le catalogue mélange les formats). */
function collectorIndex(collectorNumber: string) {
  return Number.parseInt(collectorNumber.replace(/\D/g, ""), 10);
}

/**
 * Listes des starter decks résolues dans le catalogue (tirages anglais de leur set). Un deck dont une carte
 * manque au catalogue est écarté plutôt que montré incomplet.
 */
export async function listPreconDecks(db: PrismaClient, locale: Locale): Promise<PreconDeckDTO[]> {
  const translations = await loadCardTranslations(locale);
  const printings = await db.printing.findMany({
    where: { language: "en", set: { code: { in: PRECON_LISTS.map((list) => list.setCode) } } },
    select: {
      collectorNumber: true,
      set: { select: { code: true } },
      card: {
        select: {
          id: true,
          name: true,
          slug: true,
          rulesText: true,
          color: true,
          cardType: true,
          printings: { where: { isActive: true }, select: { imagePath: true, language: true, printedRulesText: true } },
        },
      },
    },
  });
  return PRECON_LISTS.flatMap((list) => {
    const bySlot = new Map(
      printings.filter((printing) => printing.set.code === list.setCode).map((printing) => [collectorIndex(printing.collectorNumber), printing.card]),
    );
    const lines = Object.entries(list.cards).map(([slot, quantity]) => ({ card: bySlot.get(Number(slot)), quantity }));
    if (lines.some((line) => !line.card)) return [];
    const resolved = lines.flatMap(({ card, quantity }) => (card ? [{ card, quantity }] : []));
    return [
      {
        id: list.id,
        appearanceCount: 0,
        averagePlacement: null,
        appearances: [],
        unknownCards: [],
        name: list.name,
        legends: resolved
          .filter(({ card }) => isLegend(card))
          .map(({ card }) => ({ cardId: card.id, name: card.name, color: card.color, imagePath: previewImage(card.printings) }))
          .sort((a, b) => a.name.localeCompare(b.name)),
        cards: resolved
          .map(({ card, quantity }) => ({
            cardId: card.id,
            name: card.name,
            quantity,
            imagePath: previewImage(card.printings),
            rulesText: localizedRulesText(card, card.printings, locale, translations),
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      },
    ];
  });
}
