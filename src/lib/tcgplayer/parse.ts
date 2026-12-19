// Réponses de TCGCSV (prix TCGplayer republiés chaque jour) : https://tcgcsv.com/docs
import { z } from "zod";

/** Catégorie « Cyberpunk TCG » sur TCGplayer. */
export const TCGPLAYER_CATEGORY_ID = 92;

const envelope = <T extends z.ZodType>(item: T) => z.object({ success: z.boolean(), results: z.array(item) });

export const tcgGroupsSchema = envelope(z.object({ groupId: z.number().int(), name: z.string() }));

export const tcgProductsSchema = envelope(
  z.object({
    productId: z.number().int(),
    name: z.string(),
    extendedData: z.array(z.object({ name: z.string(), value: z.string() })).default([]),
  }),
);

export const tcgPricesSchema = envelope(
  z.object({
    productId: z.number().int(),
    marketPrice: z.number().nullable(),
    subTypeName: z.string(),
  }),
);

export type TcgGroup = z.infer<typeof tcgGroupsSchema>["results"][number];
export type TcgProductRow = z.infer<typeof tcgProductsSchema>["results"][number];
export type TcgPriceRow = z.infer<typeof tcgPricesSchema>["results"][number];

/** Produit d'un groupe, prêt pour la correspondance : numéro de carte (null pour un produit scellé). */
export type TcgProduct = { productId: number; name: string; number: string | null; groupName: string };

export function toTcgProduct(row: TcgProductRow, groupName: string): TcgProduct {
  const number = row.extendedData.find((entry) => entry.name === "Number")?.value.trim() || null;
  return { productId: row.productId, name: row.name, number, groupName };
}

/** Prix de marché par produit : finition « Normal », sinon la seule finition vendue. */
export function marketPriceByProduct(rows: TcgPriceRow[]): Map<number, number> {
  const byProduct = new Map<number, TcgPriceRow[]>();
  for (const row of rows) {
    if (row.marketPrice == null || row.marketPrice <= 0) continue;
    byProduct.set(row.productId, [...(byProduct.get(row.productId) ?? []), row]);
  }
  const prices = new Map<number, number>();
  for (const [productId, list] of byProduct) {
    const chosen = list.find((row) => row.subTypeName === "Normal") ?? (list.length === 1 ? list[0] : null);
    if (chosen?.marketPrice != null) prices.set(productId, chosen.marketPrice);
  }
  return prices;
}
