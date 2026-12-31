// Catalogue et prix Cardmarket de la base locale, en lecture seule.
import { prisma } from "@/lib/prisma";

export type Prices = { trend: number | null; low: number | null; avg30: number | null };
export type Product = {
  id: string;
  image: string | null;
  name: string;
  subname: string | null;
  localizedName: string | null;
  number: string;
  set: string;
  setCode: string;
  language: string;
  rarity: string | null;
  prices: Prices;
};

export async function loadProducts(): Promise<Product[]> {
  const printings = await prisma.printing.findMany({
    where: { isActive: true },
    include: { card: true, set: true, prices: { where: { source: { code: "cardmarket" } } } },
  });
  return printings.map((printing) => {
    const price = (kind: string) => {
      const amount = printing.prices.find((row) => row.kind === kind)?.amount;
      return amount == null ? null : Number(amount);
    };
    return {
      id: printing.id,
      image: printing.imagePath?.split("/").pop() ?? null,
      name: printing.card.name,
      subname: printing.card.subname,
      localizedName: printing.localizedName,
      number: printing.collectorNumber,
      set: printing.set.name,
      setCode: printing.set.code,
      language: printing.language,
      rarity: printing.rarity,
      prices: { trend: price("trend"), low: price("low"), avg30: price("avg30") },
    };
  });
}

/** Date du dernier import des prix. */
export async function pricesDate(): Promise<string | null> {
  const { _max } = await prisma.price.aggregate({ _max: { updatedAt: true } });
  return _max.updatedAt?.toISOString() ?? null;
}

/** Produit scellé ou lot du catalogue, par opposition à une carte (numéro de produit Cardmarket, 5 chiffres ou plus). */
export const isCard = ({ number }: Product) => !/^\d{5,}$/.test(number);
