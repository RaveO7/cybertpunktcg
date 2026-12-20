// Correspondance produits TCGplayer → impressions du catalogue : extension, numéro, puis nom.
import { numberMatches, normalizeText } from "../cards/search";
import { productNameKey } from "../cardmarket/keys";
import type { LocalPrinting, LocalSet, PriceAssignment } from "../cardmarket/types";
import type { TcgProduct } from "./parse";

/** Noms de groupe TCGplayer qui diffèrent du nom de l'extension du catalogue (clés normalisées). */
const GROUP_ALIASES: Readonly<Record<string, string>> = {
  "night city brawl season 1": "night city brawl s 1",
  "edgerunner open season 1": "edgerunner open s 1",
  "alpha kit": "alpha",
};

/** Code de l'extension du catalogue d'un groupe TCGplayer, null si inconnu. Les tirages FR sont exclus (jumeaux). */
export function setCodeForGroup(groupName: string, sets: LocalSet[]): string | null {
  const key = normalizeText(groupName);
  const wanted = GROUP_ALIASES[key] ?? key;
  return sets.find((set) => !set.code.endsWith("-fr") && normalizeText(set.name) === wanted)?.code ?? null;
}

export type TcgMatchReport = {
  assignments: PriceAssignment[];
  pricedProducts: number;
  unknownGroups: string[];
  unmatchedSamples: string[];
};

/** Associe chaque produit coté à une seule impression de son extension (même numéro et même nom). */
export function matchTcgplayerPrices(
  products: TcgProduct[],
  prices: Map<number, number>,
  sets: LocalSet[],
  printings: LocalPrinting[],
): TcgMatchReport {
  const printingsBySet = new Map<string, LocalPrinting[]>();
  for (const printing of printings) {
    printingsBySet.set(printing.setCode, [...(printingsBySet.get(printing.setCode) ?? []), printing]);
  }
  const setByGroup = new Map<string, string | null>();
  const unknownGroups = new Set<string>();
  const unmatched: string[] = [];
  const assignments: PriceAssignment[] = [];
  let pricedProducts = 0;
  for (const product of products) {
    const amount = prices.get(product.productId);
    if (amount == null || !product.number) continue;
    pricedProducts += 1;
    if (!setByGroup.has(product.groupName)) setByGroup.set(product.groupName, setCodeForGroup(product.groupName, sets));
    const setCode = setByGroup.get(product.groupName);
    if (!setCode) {
      unknownGroups.add(product.groupName);
      continue;
    }
    // TCGplayer ajoute souvent la rareté ou la variante en fin de nom : « Judy Alvarez - … (Epic) », « Sandevistan (Top 4) ».
    const nameKey = productNameKey(product.name.replace(/\s*\([^()]*\)\s*$/, ""));
    const hits = (printingsBySet.get(setCode) ?? []).filter(
      (printing) => numberMatches(printing.collectorNumber, product.number!) && productNameKey(printing.name) === nameKey,
    );
    if (hits.length !== 1) {
      if (unmatched.length < 20) unmatched.push(`${product.groupName} #${product.number} ${product.name}`);
      continue;
    }
    assignments.push({ printingId: hits[0].id, amount: amount.toFixed(2), productId: product.productId });
  }
  return { assignments, pricedProducts, unknownGroups: [...unknownGroups], unmatchedSamples: unmatched };
}
