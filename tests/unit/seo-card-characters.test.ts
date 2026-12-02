import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { canonicalCharacterNames, cardCharacters, characterCardNames, sameCharacterCards } from "../../src/lib/seo/card-characters";
import type { PublicCard } from "../../src/lib/seo/public-catalog";

function card(englishName: string): PublicCard {
  return {
    id: englishName,
    slug: englishName.toLowerCase().replace(/[^a-z]+/g, "-"),
    mainPrintingId: null,
    name: englishName,
    englishName,
    translated: true,
    color: "Yellow",
    cardType: "Legend",
    legal: true,
    cost: null,
    power: null,
    ram: null,
    rulesText: null,
    flavorText: null,
    keywords: [],
    tags: [],
    image: null,
    thumb: null,
    artist: null,
    marketPrice: null,
    pricePrintingId: null,
    printings: [],
  };
}

describe("personnages d'une carte", () => {
  it("lit les personnages avant les deux-points", () => {
    assert.deepEqual(cardCharacters("Jackie & V: Chooms to the End"), ["Jackie", "V"]);
    assert.deepEqual(cardCharacters("Rebecca: Having a Moment"), ["Rebecca"]);
    assert.deepEqual(cardCharacters("Armored Minotaur"), []);
  });

  it("relie un prénom au nom complet, sans confondre V et Viktor Vektor", () => {
    const duo = card("Jackie & V: Chooms to the End");
    const cards = [
      duo,
      card("Jackie Welles: Ride or Die Choom"),
      card("V: Streetkid"),
      card("Viktor Vektor: Sit Down and Relax"),
      card("Floor It"),
    ];
    assert.deepEqual(
      sameCharacterCards(cards, duo, 6).map((other) => other.englishName),
      ["Jackie Welles: Ride or Die Choom", "V: Streetkid"],
    );
    assert.deepEqual(sameCharacterCards(cards, cards[1], 6).map((other) => other.englishName), ["Jackie & V: Chooms to the End"]);
    assert.deepEqual(sameCharacterCards(cards, cards[4], 6), []);
  });

  it("nom canonique : la variante la plus complète, Légendes et Unités seulement", () => {
    const gear = { ...card("Satori: Sword of Saburo"), cardType: "Gear" };
    const names = canonicalCharacterNames([
      card("Jackie & V: Chooms to the End"),
      { ...card("Jackie Welles: Ride or Die Choom"), cardType: "Unit" },
      card("V: Streetkid"),
      card("Viktor Vektor: Sit Down and Relax"),
      gear,
    ]);
    assert.deepEqual(Object.fromEntries(names), { Jackie: "Jackie Welles", V: "V", "Jackie Welles": "Jackie Welles", "Viktor Vektor": "Viktor Vektor" });
    assert.deepEqual(characterCardNames(gear), []);
  });
});
