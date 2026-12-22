import { describe, expect, it } from "vitest";
import { outboundClickSchema } from "../../src/lib/api-schemas";
import { buyTrackingAttributes, outboundClickBody } from "../../src/lib/client/outbound-click";

describe("outboundClickSchema", () => {
  it("accepte un emplacement de carte avec sa carte et le deck sans carte", () => {
    for (const placement of ["card", "printing", "modal", "wishlist"]) {
      expect(outboundClickSchema.safeParse({ placement, card: "johnny-silverhand", locale: "fr" }).success).toBe(true);
    }
    expect(outboundClickSchema.safeParse({ placement: "deck", locale: "en" }).success).toBe(true);
  });

  it("refuse un emplacement inconnu, une carte manquante ou une carte sur le deck", () => {
    expect(outboundClickSchema.safeParse({ placement: "ebay", card: "x", locale: "fr" }).success).toBe(false);
    expect(outboundClickSchema.safeParse({ placement: "card", locale: "fr" }).success).toBe(false);
    expect(outboundClickSchema.safeParse({ placement: "card", card: "", locale: "fr" }).success).toBe(false);
    expect(outboundClickSchema.safeParse({ placement: "deck", card: "johnny-silverhand", locale: "fr" }).success).toBe(false);
    expect(outboundClickSchema.safeParse({ placement: "card", card: "x", locale: "pt" }).success).toBe(false);
  });
});

describe("outboundClickBody", () => {
  it("lit l'emplacement et la carte posés par buyTrackingAttributes", () => {
    // Le `dataset` du navigateur : attributs data-* en camelCase.
    const dataset = (attributes: Record<string, string | undefined>) =>
      Object.fromEntries(Object.entries(attributes).map(([name, value]) => [name.slice(5).replace(/-(\w)/g, (_, c: string) => c.toUpperCase()), value]));
    const card = outboundClickBody(dataset(buyTrackingAttributes("printing", "johnny-silverhand")), "fr");
    expect(card).toEqual({ placement: "printing", card: "johnny-silverhand", locale: "fr" });
    expect(outboundClickSchema.safeParse(card).success).toBe(true);
    const deck = outboundClickBody(dataset(buyTrackingAttributes("deck")), "en");
    expect(deck).toEqual({ placement: "deck", locale: "en" });
    expect(outboundClickSchema.safeParse(deck).success).toBe(true);
  });

  it("ignore un élément qui n'est pas un lien d'achat", () => {
    expect(outboundClickBody({}, "fr")).toBeNull();
  });
});
