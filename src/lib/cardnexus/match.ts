// Prix CardNexus de nos impressions, reliées par l'id Cardmarket que les deux catalogues connaissent.
import type { CardnexusPrice, CardnexusProduct } from "./parse";

type LocalPrinting = { id: string; language: string; cardmarketProductId: number | null };

/** Prix des annonces de vendeurs européens (€) dans une langue, un par état. */
function lowsInLanguage(price: CardnexusPrice, finish: string, language: string) {
  const conditions = Object.values(price.pricesByFinish[finish]?.cardnexus?.regions.eu?.byCondition ?? {});
  return conditions.flatMap((condition) => condition.byLanguage[language]?.low ?? []);
}

/**
 * Un produit Cardmarket vaut pour toutes les langues d'une carte : chaque impression ne reçoit que le prix des
 * annonces de sa langue. Sans annonce, elle n'a pas de prix. `linked` compte les impressions trouvées chez CardNexus.
 */
export function matchCardnexusPrices(products: CardnexusProduct[], prices: CardnexusPrice[], printings: LocalPrinting[]) {
  const priceByProduct = new Map(prices.map((price) => [price.productId, price]));
  const variantsByCardmarketId = new Map<number, { productId: number; finish: string }[]>();
  for (const product of products) {
    for (const { id, finish } of product.externalIds?.cardmarket ?? []) {
      variantsByCardmarketId.set(id, [...(variantsByCardmarketId.get(id) ?? []), { productId: product.id, finish }]);
    }
  }
  const assignments: { printingId: string; amount: string }[] = [];
  let linked = 0;
  for (const printing of printings) {
    const variants = printing.cardmarketProductId == null ? undefined : variantsByCardmarketId.get(printing.cardmarketProductId);
    if (!variants) continue;
    linked += 1;
    const lows = variants.flatMap(({ productId, finish }) => {
      const price = priceByProduct.get(productId);
      return price ? lowsInLanguage(price, finish, printing.language) : [];
    });
    if (lows.length > 0) assignments.push({ printingId: printing.id, amount: Math.min(...lows).toFixed(2) });
  }
  return { assignments, linked };
}
