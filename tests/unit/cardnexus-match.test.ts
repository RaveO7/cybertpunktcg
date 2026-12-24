import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { matchCardnexusPrices } from "@/lib/cardnexus/match";
import { cardnexusPriceSchema, cardnexusProductSchema, parseCardnexusFeed } from "@/lib/cardnexus/parse";

const product = (id: number, cardmarket: { finish: string; id: number }[]) => ({ id, externalIds: { cardmarket } });
const eu = (byCondition: Record<string, { byLanguage: Record<string, { low: number }> }>) => ({ cardnexus: { regions: { eu: { byCondition } } } });
const printing = (id: string, language: string, cardmarketProductId: number | null) => ({ id, language, cardmarketProductId });

describe("prix CardNexus d'une impression", () => {
  it("prend l'annonce la moins chère de sa langue, tous états confondus", () => {
    const prices = [
      {
        productId: 1,
        pricesByFinish: {
          Standard: eu({ NM: { byLanguage: { en: { low: 3 }, fr: { low: 5 } } }, LP: { byLanguage: { en: { low: 2 } } } }),
        },
      },
    ];
    const printings = [printing("en", "en", 10), printing("fr", "fr", 10), printing("inconnue", "en", 99), printing("sans-id", "en", null)];
    expect(matchCardnexusPrices([product(1, [{ finish: "Standard", id: 10 }])], prices, printings)).toEqual({
      assignments: [
        { printingId: "en", amount: "2.00" },
        { printingId: "fr", amount: "5.00" },
      ],
      linked: 2,
    });
  });

  it("ne mélange pas les finitions qui ont chacune leur produit Cardmarket", () => {
    const products = [product(1, [{ finish: "Standard", id: 10 }, { finish: "Foil", id: 11 }])];
    const prices = [
      {
        productId: 1,
        pricesByFinish: { Standard: eu({ NM: { byLanguage: { en: { low: 1 } } } }), Foil: eu({ NM: { byLanguage: { en: { low: 8 } } } }) },
      },
    ];
    expect(matchCardnexusPrices(products, prices, [printing("foil", "en", 11)]).assignments).toEqual([{ printingId: "foil", amount: "8.00" }]);
  });
});

describe("fichiers CardNexus", () => {
  it("lit les exemples de la documentation", () => {
    const catalog = { id: 50212, name: "Black Lotus", externalIds: { cardmarket: [{ finish: "Standard", id: 5748 }], scryfallId: "x" } };
    const price = {
      productId: 50212,
      pricesByFinish: {
        Standard: {
          cardmarket: { currency: "EUR", marketValue: 43.75 },
          cardnexus: {
            low: { amount: 38.5, currency: "EUR" },
            regions: { eu: { currency: "EUR", low: 38.5, byCondition: { LP: { low: 38.5, byLanguage: { en: { low: 38.5, listingCount: 5 } } } } } },
          },
        },
        Foil: { cardmarket: { currency: "EUR", marketValue: 79.9 } },
      },
    };
    const products = parseCardnexusFeed(gzipSync(`${JSON.stringify(catalog)}\n`), cardnexusProductSchema);
    const prices = parseCardnexusFeed(gzipSync(`${JSON.stringify(price)}\n`), cardnexusPriceSchema);
    expect(matchCardnexusPrices(products, prices, [printing("lotus", "en", 5748)]).assignments).toEqual([
      { printingId: "lotus", amount: "38.50" },
    ]);
  });
});
