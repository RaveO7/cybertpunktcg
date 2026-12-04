import { describe, expect, it } from "vitest";
import { localizedRulesText } from "@/i18n/cards";

const card = { slug: "floor-it", rulesText: "Give a rival Unit -1 power." };
const english = { language: "en", printedRulesText: "Give a rival Unit -1 power." };
const french = { language: "fr", printedRulesText: "Donnez -1 en puissance à une Unité rivale." };
const translations = { "floor-it": { source: card.rulesText, text: "Gib einer gegnerischen Einheit -1 Stärke." } };

describe("localizedRulesText", () => {
  it("prend l'impression officielle dans la langue de la page", () => {
    expect(localizedRulesText(card, [english, french], "fr", translations)).toBe(french.printedRulesText);
  });

  it("sinon la traduction du site à jour, sinon le texte anglais", () => {
    expect(localizedRulesText(card, [english], "de", translations)).toBe(translations["floor-it"].text);
    const stale = { "floor-it": { source: "ancien texte", text: "veraltet" } };
    expect(localizedRulesText(card, [english], "de", stale)).toBe(card.rulesText);
    expect(localizedRulesText(card, [english, french], "en", translations)).toBe(card.rulesText);
  });
});
