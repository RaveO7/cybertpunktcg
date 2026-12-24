// Fichiers de données CardNexus (catalogue et prix d'un jeu) : https://docs.cardnexus.com/feeds
import { gunzipSync } from "node:zlib";
import { z } from "zod";

export const cardnexusGamesSchema = z.object({ data: z.array(z.object({ id: z.string(), name: z.string() })) });

/** Lien de téléchargement signé d'un fichier ; `lastRefreshedAt` = dernière mise à jour du fichier. */
export const cardnexusFeedSchema = z.object({ url: z.url({ protocol: /^https$/ }), lastRefreshedAt: z.iso.datetime() });

export const cardnexusProductSchema = z.object({
  id: z.number().int(),
  externalIds: z.object({ cardmarket: z.array(z.object({ finish: z.string(), id: z.number().int() })).default([]) }).nullable(),
});

const byLanguageSchema = z.record(z.string(), z.object({ low: z.number().positive() }));

export const cardnexusPriceSchema = z.object({
  productId: z.number().int(),
  pricesByFinish: z.record(
    z.string(),
    z.object({
      cardnexus: z
        .object({
          regions: z.object({
            eu: z.object({ byCondition: z.record(z.string(), z.object({ byLanguage: byLanguageSchema.default({}) })) }).optional(),
          }),
        })
        .optional(),
    }),
  ),
});

export type CardnexusProduct = z.infer<typeof cardnexusProductSchema>;
export type CardnexusPrice = z.infer<typeof cardnexusPriceSchema>;

/** Contenu d'un fichier `.ndjson.gz` : un objet JSON par ligne. */
export function parseCardnexusFeed<T extends z.ZodType>(file: Uint8Array, schema: T): z.infer<T>[] {
  return gunzipSync(file)
    .toString("utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => schema.parse(JSON.parse(line)));
}
