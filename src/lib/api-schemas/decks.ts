import { z } from "zod";
import { apiMessage as m } from "../app-error";
import { DECK_RULES } from "../deck-rules";
import { id, notesSchema } from "./common";

const deckNameSchema = z
  .string({ error: m("decks.invalidName") })
  .trim()
  .min(1, m("decks.nameRequired"))
  .max(60, m("decks.nameTooLong", { max: 60 }));

/** Liste complète des cartes d'un deck (remplace l'existante). Un deck peut rester incomplet ou illégal. */
const deckCardsSchema = z
  .array(
    z.object({
      cardId: id,
      quantity: z.number({ error: m("collection.invalidQuantity") }).int(m("collection.invalidQuantity")).min(1, m("collection.invalidQuantity")).max(9, m("collection.invalidQuantity")),
    }),
  )
  .max(150, m("decks.tooManyCards"));

/** Sideboard complet (remplace l'existant) : 7 exemplaires au plus. Les Legends sont refusées par src/lib/decks.ts. */
const deckSideboardSchema = z
  .array(
    z.object({
      cardId: id,
      quantity: z
        .number({ error: m("collection.invalidQuantity") })
        .int(m("collection.invalidQuantity"))
        .min(1, m("collection.invalidQuantity"))
        .max(DECK_RULES.maxCopies, m("collection.invalidQuantity")),
    }),
  )
  .refine((entries) => entries.reduce((sum, entry) => sum + entry.quantity, 0) <= DECK_RULES.sideboard, {
    error: m("decks.sideboardTooMany", { max: DECK_RULES.sideboard }),
  });

export const deckCreateSchema = z.object({
  name: deckNameSchema.optional(),
  cards: deckCardsSchema.optional(),
  sideboard: deckSideboardSchema.optional(),
});

export const deckPatchSchema = z.object({
  name: deckNameSchema.optional(),
  notes: notesSchema,
  cards: deckCardsSchema.optional(),
  sideboard: deckSideboardSchema.optional(),
});

/** Pages affichées au plus dans l'onglet Méta : au-delà, « Afficher plus » disparaît. */
export const META_MAX_PAGES = 20;

/** Onglet Méta : tri et nombre de pages affichées (« Afficher plus »). Valeur illisible : valeurs par défaut. */
export const metaDecksQuerySchema = z.object({
  sort: z.enum(["recent", "played", "best"]).catch("recent"),
  pages: z.coerce.number().int().min(1).max(META_MAX_PAGES).catch(1),
  /** Couleurs des trois Legends, lettres triées (« rry » = rouge, rouge, jaune). */
  colors: z.string().regex(/^r*b*g*y*$/).min(1).max(3).nullable().catch(null),
  /** Nom d'une Legend (toutes ses versions). */
  legend: z.string().trim().min(1).max(80).nullable().catch(null),
});
