import { describe, expect, it } from "vitest";
import { toDisplayPrinting } from "@/lib/pricing/display-catalog";
import type { PrintingDTO } from "@/lib/types";

const rates = [{ day: "2026-12-11", usd: 1.1, gbp: 0.85 }];
const day = "2026-12-12";

function printing(overrides: Partial<PrintingDTO>): PrintingDTO {
  return {
    id: "p",
    cardId: "c",
    externalId: "e",
    setCode: "s",
    setName: "Set",
    collectorNumber: "001",
    rarity: null,
    language: "en",
    localizedName: null,
    imagePath: null,
    artist: null,
    printedRulesText: null,
    officialFinish: null,
    cardmarketProductId: null,
    marketPrice: null,
    previousMarketPrice: null,
    tcgplayerPrice: null,
    previousTcgplayerPrice: null,
    tcgplayerProductId: null,
    ...overrides,
  };
}

describe("toDisplayPrinting", () => {
  it("garde le prix Cardmarket en € et le recopie pour la liste de souhaits", () => {
    const shown = toDisplayPrinting(printing({ marketPrice: "10", previousMarketPrice: "8", tcgplayerPrice: "15" }), "EUR", rates, day);
    expect(shown).toMatchObject({
      marketPrice: "10.00",
      previousMarketPrice: "8.00",
      priceConverted: false,
      priceSource: "cardmarket",
      cardmarketPrice: "10",
    });
  });

  it("prend TCGplayer en $ avec son prix précédent", () => {
    const shown = toDisplayPrinting(
      printing({ marketPrice: "10", previousMarketPrice: "8", tcgplayerPrice: "15", previousTcgplayerPrice: "14" }),
      "USD",
      rates,
      day,
    );
    expect(shown).toMatchObject({ marketPrice: "15.00", previousMarketPrice: "14.00", priceConverted: false, priceSource: "tcgplayer" });
  });

  it("convertit Cardmarket en $ quand TCGplayer n'a pas de prix, prix précédent au même taux", () => {
    const shown = toDisplayPrinting(printing({ marketPrice: "10", previousMarketPrice: "8" }), "USD", rates, day);
    expect(shown).toMatchObject({ marketPrice: "11.00", previousMarketPrice: "8.80", priceConverted: true, priceSource: "cardmarket" });
  });

  it("convertit Cardmarket et son guide en £", () => {
    const shown = toDisplayPrinting(printing({ marketPrice: "10", priceGuide: { low: "2", avg: "4" } }), "GBP", rates, day);
    expect(shown).toMatchObject({ marketPrice: "8.50", priceConverted: true, priceGuide: { low: "1.70", avg: "3.40" } });
  });

  it("reste sans prix quand aucune source n'en a", () => {
    expect(toDisplayPrinting(printing({}), "USD", rates, day)).toMatchObject({ marketPrice: null, priceSource: null, priceConverted: false });
  });
});
