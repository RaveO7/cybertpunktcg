import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cardnexusOrder } from "../../src/lib/deck-cardnexus";
import { deckShortfall, sideboardShortfall } from "../../src/lib/deck-rules";
import type { CardDTO, PrintingDTO } from "../../src/lib/types";

function card(id: string, canonicalName: string): CardDTO {
  return {
    id,
    externalId: id,
    slug: id,
    name: canonicalName.split(":")[0],
    subname: null,
    canonicalName,
    rulesText: null,
    flavorText: null,
    color: "Red",
    cardType: "Unit",
    isEddiable: null,
    cost: 2,
    power: 2,
    ram: 1,
    legality: "legal",
    tags: [],
    keywords: [],
  };
}

function printing(id: string, cardId: string, marketPrice: string | null, cardmarketProductId: number | null): PrintingDTO {
  return {
    id,
    cardId,
    externalId: id,
    setCode: "set",
    setName: "Set",
    collectorNumber: "001",
    rarity: null,
    language: "en",
    localizedName: null,
    imagePath: null,
    artist: null,
    printedRulesText: null,
    officialFinish: null,
    cardmarketProductId,
    marketPrice,
    previousMarketPrice: null,
    tcgplayerPrice: null,
    previousTcgplayerPrice: null,
    tcgplayerProductId: null,
  };
}

const goro = card("goro", "Goro Takemura: Hands Unclean");
const unit = card("unit", "Corpo Security");
const promo = card("promo", "Unpriced Promo");
const printingsByCard = new Map([
  // Le tirage le moins cher (2 €) est celui du produit 200.
  ["goro", [printing("goro-a", "goro", "5", 100), printing("goro-b", "goro", "2", 200)]],
  ["unit", [printing("unit-a", "unit", "0.5", 300)]],
  ["promo", [printing("promo-a", "promo", null, null)]],
]);

describe("cardnexusOrder", () => {
  it("manquantes du deck : produit du tirage le moins cher, nom anglais complet, cartes complètes ignorées", () => {
    const shortfall = deckShortfall(
      [
        { card: goro, quantity: 1 },
        { card: unit, quantity: 3 },
        { card: promo, quantity: 2 },
      ],
      printingsByCard,
      new Map([["unit", 1], ["goro", 1]]),
    );
    assert.deepEqual(cardnexusOrder(shortfall.lines, printingsByCard), {
      items: [
        { cardmarketProductId: 300, quantity: 2 },
        { cardmarketProductId: null, quantity: 2 },
      ],
      text: "2 Corpo Security\n2 Unpriced Promo",
    });
  });

  it("une carte manquante au deck et au sideboard n'est listée qu'une fois, quantités additionnées", () => {
    const main = [{ card: unit, quantity: 3 }];
    const side = [{ card: unit, quantity: 2 }, { card: goro, quantity: 1 }];
    const owned = new Map<string, number>();
    const lines = [...deckShortfall(main, printingsByCard, owned).lines, ...sideboardShortfall(side, main, printingsByCard, owned).lines];
    assert.deepEqual(cardnexusOrder(lines, printingsByCard), {
      items: [
        { cardmarketProductId: 300, quantity: 5 },
        { cardmarketProductId: 200, quantity: 1 },
      ],
      text: "5 Corpo Security\n1 Goro Takemura: Hands Unclean",
    });
  });

  it("tirage le moins cher sans id Cardmarket : un autre tirage relié de la carte", () => {
    const byCard = new Map([["goro", [printing("goro-a", "goro", "5", 100), printing("goro-b", "goro", "2", null)]]]);
    const shortfall = deckShortfall([{ card: goro, quantity: 1 }], byCard, new Map());
    assert.deepEqual(cardnexusOrder(shortfall.lines, byCard).items, [{ cardmarketProductId: 100, quantity: 1 }]);
  });
});
