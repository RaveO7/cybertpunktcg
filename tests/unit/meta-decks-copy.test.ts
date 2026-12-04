import { describe, expect, it } from "vitest";
import { metaDeckCopy } from "@/lib/meta-decks/copy";
import type { MetaDeckDTO } from "@/lib/meta-decks/read";

const legend = (cardId: string, name: string) => ({ cardId, name, color: null, imagePath: null });

const deck: MetaDeckDTO = {
  id: "m1",
  appearanceCount: 2,
  averagePlacement: 3,
  legends: [legend("a", "Jackie Welles"), legend("b", "Padre")],
  cards: [
    { cardId: "a", name: "Jackie Welles", quantity: 1, imagePath: null, rulesText: null },
    { cardId: "c", name: "Gun", quantity: 3, imagePath: null, rulesText: null },
  ],
  unknownCards: [{ name: "Carte inconnue", quantity: 2 }],
  appearances: [],
};

describe("metaDeckCopy", () => {
  it("nomme le deck d'après ses Legends et ne copie que les cartes connues", () => {
    expect(metaDeckCopy(deck, "Deck méta")).toEqual({
      name: "Jackie Welles / Padre",
      cards: [
        { cardId: "a", quantity: 1 },
        { cardId: "c", quantity: 3 },
      ],
    });
  });

  it("prend le nom de secours sans Legend et coupe à 60 caractères", () => {
    expect(metaDeckCopy({ ...deck, legends: [] }, "Deck méta").name).toBe("Deck méta");
    expect(metaDeckCopy({ ...deck, legends: [legend("x", "X".repeat(80))] }, "Deck méta").name).toHaveLength(60);
  });
});
