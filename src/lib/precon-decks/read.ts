import type { PrismaClient } from "@prisma/client";
import type { PrintingLanguage } from "@/lib/cards/default-printing";
import { DECK_CARD_SELECT, deckCardLines, deckLegends, type MetaDeckDetail, type MetaDeckDTO } from "@/lib/meta-decks/read";
import { PRECON_LISTS, type PreconList } from "./lists";

/** Deck préconstruit affiché comme un deck méta (même carte), sans classement. */
export type PreconDeckDTO = MetaDeckDTO & { name: string };
/** `setCode` : set Retail anglais du starter deck (tirage par défaut de ses cartes). */
export type PreconDeckDetail = MetaDeckDetail & { name: string; setCode: string };

/** Numéro de collection « 010 », « 10 » ou « β010 » → 10 (le catalogue mélange les formats). */
function collectorIndex(collectorNumber: string) {
  return Number.parseInt(collectorNumber.replace(/\D/g, ""), 10);
}

/**
 * Listes des starter decks résolues dans le catalogue (tirages anglais de leur set). Un deck dont une carte
 * manque au catalogue est écarté plutôt que montré incomplet.
 */
async function resolvePrecons(db: PrismaClient, lists: PreconList[], language: PrintingLanguage) {
  const printings = await db.printing.findMany({
    where: { language: "en", set: { code: { in: lists.map((list) => list.setCode) } } },
    select: { collectorNumber: true, set: { select: { code: true } }, card: { select: DECK_CARD_SELECT } },
  });
  return lists.flatMap((list) => {
    const bySlot = new Map(
      printings.filter((printing) => printing.set.code === list.setCode).map((printing) => [collectorIndex(printing.collectorNumber), printing.card]),
    );
    const lines = Object.entries(list.cards).map(([slot, quantity]) => ({ card: bySlot.get(Number(slot)), quantity }));
    if (lines.some((line) => !line.card)) return [];
    const rows = lines.flatMap(({ card, quantity }) => (card ? [{ card, quantity }] : []));
    const deck: PreconDeckDTO = {
      id: list.id,
      name: list.name,
      appearanceCount: 0,
      averagePlacement: null,
      appearances: [],
      unknownCards: [],
      legends: deckLegends(rows, language),
      cards: rows.map(({ card, quantity }) => ({ cardId: card.id, name: card.name, quantity })).sort((a, b) => a.name.localeCompare(b.name)),
      // Un starter deck est vendu sans sideboard : ses 7 places restent vides.
      sideboard: [],
    };
    return [{ deck, rows }];
  });
}

export async function listPreconDecks(db: PrismaClient, language: PrintingLanguage): Promise<PreconDeckDTO[]> {
  return (await resolvePrecons(db, PRECON_LISTS, language)).map(({ deck }) => deck);
}

/** Un starter deck et ses cartes détaillées, ou null (identifiant inconnu ou carte absente du catalogue). */
export async function getPreconDeck(db: PrismaClient, id: string, language: PrintingLanguage): Promise<PreconDeckDetail | null> {
  const list = PRECON_LISTS.find((entry) => entry.id === id);
  if (!list) return null;
  const [resolved] = await resolvePrecons(db, [list], language);
  return resolved ? { ...resolved.deck, setCode: list.setCode, lines: deckCardLines(resolved.rows, language), sideboardLines: [] } : null;
}
