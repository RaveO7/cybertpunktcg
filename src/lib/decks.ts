// Decks enregistrés par compte. La validité (Legends, taille, RAM…) est calculée à l'affichage
// (src/lib/deck-rules.ts) : un deck en cours de construction peut être incomplet.
import { Prisma } from "@prisma/client";
import { DECK_RULES, isDeckCard, isLegend } from "./deck-rules";
import { prisma } from "./prisma";
import type { DeckDTO } from "./types";
import { fail } from "./app-error";

/** Nombre maximum de decks par compte. */
export const MAX_DECKS = 100;

const DEFAULT_NAME = "Nouveau deck";

type CardInput = { cardId: string; quantity: number };
type CreateInput = { name?: string; cards?: CardInput[]; sideboard?: CardInput[] };
type PatchInput = { name?: string; notes?: string | null; cards?: CardInput[]; sideboard?: CardInput[] };

const cardSelect = { select: { cardId: true, quantity: true } } as const;
const include = { cards: cardSelect, sideboard: cardSelect } as const;

type Row = {
  id: string;
  name: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  cards: CardInput[];
  sideboard: CardInput[];
};

const toEntries = (rows: CardInput[]) => rows.map(({ cardId, quantity }) => ({ cardId, quantity }));

function toDTO(row: Row): DeckDTO {
  return {
    id: row.id,
    name: row.name,
    notes: row.notes,
    cards: toEntries(row.cards),
    sideboard: toEntries(row.sideboard),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Regroupe les doublons d'une liste, chaque carte plafonnée à `max` exemplaires. */
function merge(cards: CardInput[], max: number) {
  const quantities = new Map<string, number>();
  for (const { cardId, quantity } of cards) quantities.set(cardId, Math.min((quantities.get(cardId) ?? 0) + quantity, max));
  return quantities;
}

/**
 * Regroupe les doublons et vérifie que chaque carte existe et est jouable (pas un produit scellé) ;
 * le sideboard refuse les Legends (sa taille est contrôlée par le schéma de la requête).
 */
async function resolveCards(cards: CardInput[], sideboard: CardInput[]) {
  const main = merge(cards, 9);
  const side = merge(sideboard, DECK_RULES.maxCopies);
  const ids = new Set([...main.keys(), ...side.keys()]);
  if (ids.size > 0) {
    const known = await prisma.card.findMany({ where: { id: { in: [...ids] }, isActive: true }, select: { id: true, cardType: true } });
    const playable = new Map(known.filter(isDeckCard).map((card) => [card.id, card]));
    if (playable.size !== ids.size) fail("common.cardNotFound");
    if ([...side.keys()].some((cardId) => isLegend(playable.get(cardId)!))) fail("decks.sideboardLegend");
  }
  const list = (map: Map<string, number>) => [...map].map(([cardId, quantity]) => ({ cardId, quantity }));
  return { cards: list(main), sideboard: list(side) };
}

export async function loadDecks(userId: string) {
  const rows = await prisma.deck.findMany({ where: { userId }, include, orderBy: { updatedAt: "desc" } });
  return rows.map(toDTO);
}

export async function createDeck(userId: string, input: CreateInput) {
  if ((await prisma.deck.count({ where: { userId } })) >= MAX_DECKS) {
    fail("decks.limitReached", 400, undefined, { max: MAX_DECKS });
  }
  const { cards, sideboard } = await resolveCards(input.cards ?? [], input.sideboard ?? []);
  const row = await prisma.deck.create({
    data: { userId, name: input.name ?? DEFAULT_NAME, cards: { create: cards }, sideboard: { create: sideboard } },
    include,
  });
  return toDTO(row);
}

/** Renomme le deck et/ou remplace sa liste de cartes et/ou son sideboard (une liste absente est gardée). */
export async function updateDeck(userId: string, id: string, input: PatchInput) {
  const existing = await prisma.deck.findFirst({ where: { id, userId }, select: { id: true } });
  if (!existing) fail("decks.notFound", 404);
  const resolved = await resolveCards(input.cards ?? [], input.sideboard ?? []);
  // Écritures imbriquées : remplacement des listes et mise à jour du deck dans une seule opération atomique.
  const replace = (list: CardInput[] | undefined, entries: CardInput[]) => (list === undefined ? undefined : { deleteMany: {}, create: entries });
  const row = await prisma.deck
    .update({
      where: { id, userId },
      data: {
        updatedAt: new Date(),
        name: input.name,
        notes: input.notes,
        cards: replace(input.cards, resolved.cards),
        sideboard: replace(input.sideboard, resolved.sideboard),
      },
      include,
    })
    .catch((error: unknown) => {
      // Deck supprimé entre le contrôle ci-dessus et l'écriture : même réponse que s'il était déjà absent.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") fail("decks.notFound", 404);
      throw error;
    });
  return toDTO(row);
}

export async function deleteDeck(userId: string, id: string) {
  const result = await prisma.deck.deleteMany({ where: { id, userId } });
  return { deletedId: result.count > 0 ? id : null };
}
