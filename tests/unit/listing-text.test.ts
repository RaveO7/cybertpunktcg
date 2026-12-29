import { describe, expect, it } from "vitest";
import { readListingText } from "../../scripts/annonces/listing-text";

describe("readListingText", () => {
  it("lit l'édition, la langue et le tournoi du titre", () => {
    expect(readListingText("Carte Cyberpunk TCG bêta (EN) night city brawl", "")).toEqual({ edition: "beta", language: "en", events: ["nightcitybrawls"] });
  });
  it("cherche dans la description ce que le titre ne dit pas", () => {
    expect(readListingText("Lot de cartes", "Version française, édition Retail")).toEqual({ edition: "retail", language: "fr", events: [] });
  });
  it("ne retient rien quand plusieurs éditions sont nommées", () => {
    expect(readListingText("Lot cartes", "beta et retail mélangées").edition).toBeNull();
  });
  it("préfère le titre à la description", () => {
    expect(readListingText("Lot beta", "J'ai aussi des cartes retail").edition).toBe("beta");
  });
});
