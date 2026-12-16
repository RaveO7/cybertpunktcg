import { z } from "zod";
import { apiMessage as m } from "../app-error";
import { id } from "./common";

/** Cartes notées au plus par ouverture (une display entière tient largement dedans). */
export const MAX_OPENING_CARDS = 400;

// Jour d'ouverture « AAAA-MM-JJ » : un jour d'avance toléré, la date locale pouvant précéder le jour UTC.
const openedAtSchema = z
  .string({ error: m("sealedOpenings.invalidDate") })
  .trim()
  .transform((text, ctx) => {
    const date = new Date(`${text}T00:00:00.000Z`);
    const real = /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
    if (!real || text < "1990-01-01") {
      ctx.addIssue({ code: "custom", message: m("sealedOpenings.invalidDate") });
      return z.NEVER;
    }
    if (text > new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)) {
      ctx.addIssue({ code: "custom", message: m("sealedOpenings.futureDate") });
      return z.NEVER;
    }
    return text;
  });

const contentsSchema = z
  .array(
    z.object({
      printingId: id,
      conditionCode: z.string().trim().min(1).max(16).default("NM"),
      quantity: z.number({ error: m("collection.invalidQuantity") }).int(m("collection.invalidQuantity")).min(1, m("collection.invalidQuantity")).max(999, m("collection.invalidQuantity")),
    }),
  )
  .max(MAX_OPENING_CARDS, m("sealedOpenings.tooManyCards"));

export const openSealedSchema = z.object({
  collectionItemId: id,
  openedAt: openedAtSchema.optional(),
  contents: contentsSchema.default([]),
  addToCollection: z.boolean(),
});

export const updateOpeningSchema = z.object({
  openedAt: openedAtSchema.optional(),
  contents: contentsSchema.optional(),
  addToCollection: z.boolean(),
});

export type OpenSealedInput = z.infer<typeof openSealedSchema>;
export type UpdateOpeningInput = z.infer<typeof updateOpeningSchema>;
