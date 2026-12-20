import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cardFace, playOrder, playSections, withPlayLanguage } from "../../src/lib/deck-play";
import { DEFAULT_PREFERENCES, normalizePreferences } from "../../src/lib/preferences";
import { CARD_BACK_IMAGE } from "../../src/lib/card-image";
import type { CardDTO, PrintingDTO } from "../../src/lib/types";

function card(partial: Partial<CardDTO> & { id: string }): CardDTO {
  return {
    externalId: partial.id,
    slug: partial.id,
    name: partial.id,
    subname: null,
    canonicalName: partial.id,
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
    ...partial,
  };
}

function printing(partial: Partial<PrintingDTO> & { id: string; cardId: string }): PrintingDTO {
  return {
    externalId: partial.id,
    setCode: "set",
    setName: "Set",
    collectorNumber: "001",
    rarity: null,
    language: "en",
    localizedName: null,
    imagePath: `/card-images/${partial.id}.webp`,
    artist: null,
    printedRulesText: null,
    officialFinish: null,
    cardmarketProductId: null,
    marketPrice: null,
    previousMarketPrice: null,
    tcgplayerPrice: null,
    previousTcgplayerPrice: null,
    tcgplayerProductId: null,
    ...partial,
  };
}

describe("playOrder", () => {
  const legend = card({ id: "legend", cardType: "Legend", cost: null });
  const program = card({ id: "program", cardType: "Program", cost: 2 });
  const unit1 = card({ id: "unit1", cost: 1 });
  const unit3 = card({ id: "unit3", cost: 3 });
  const cardsById = new Map([legend, program, unit1, unit3].map((entry) => [entry.id, entry]));

  it("range les Legends, puis par type et coût", () => {
    const order = playOrder(
      [
        { cardId: "program", quantity: 2 },
        { cardId: "unit3", quantity: 1 },
        { cardId: "legend", quantity: 1 },
        { cardId: "unit1", quantity: 3 },
      ],
      cardsById,
    );
    assert.deepEqual(
      order.map((line) => line.card.id),
      ["legend", "unit1", "unit3", "program"],
    );
  });

  it("garde une ligne par carte avec ses exemplaires, sans les cartes inconnues ni vides", () => {
    const order = playOrder(
      [
        { cardId: "unit1", quantity: 3 },
        { cardId: "missing", quantity: 2 },
        { cardId: "unit3", quantity: 0 },
      ],
      cardsById,
    );
    assert.deepEqual(order, [{ card: unit1, quantity: 3 }]);
  });
});

describe("playSections", () => {
  it("regroupe par type dans l'ordre Legend, Unit, Gear, Program, puis les autres, sans section vide", () => {
    const lines = playOrder(
      ["legend:Legend", "prog:Program", "u1:Unit", "u3:Unit", "box:Sealed"].map((entry) => ({ cardId: entry.split(":")[0], quantity: 1 })),
      new Map(
        ["legend:Legend", "prog:Program", "u1:Unit", "u3:Unit", "box:Sealed"].map((entry) => {
          const [id, cardType] = entry.split(":");
          return [id, card({ id, cardType, cost: id === "u3" ? 3 : 1 })];
        }),
      ),
    );
    assert.deepEqual(
      playSections(lines).map((section) => [section.key, section.lines.map((line) => line.card.id)]),
      [
        ["Legend", ["legend"]],
        ["Unit", ["u1", "u3"]],
        ["Program", ["prog"]],
        ["other", ["box"]],
      ],
    );
  });
});

describe("cardFace", () => {
  const unit = card({ id: "unit", name: "Jackie", subname: "Welles", rulesText: "Draw a card." });
  const english = printing({ id: "en1", cardId: "unit" });
  const french = printing({
    id: "fr1",
    cardId: "unit",
    language: "fr",
    localizedName: "Jackie : Welles",
    printedRulesText: "Piochez une carte.",
  });
  const translations = { unit: { source: "Draw a card.", text: "Ziehe eine Karte." } };

  it("anglais : impression anglaise et texte de la carte", () => {
    assert.deepEqual(cardFace(unit, [french, english], "en", {}), {
      name: "Jackie: Welles",
      imagePath: english.imagePath,
      imageInLanguage: true,
      rulesText: "Draw a card.",
      source: "official",
    });
  });

  it("français : impression officielle française", () => {
    assert.deepEqual(cardFace(unit, [english, french], "fr", {}), {
      name: "Jackie : Welles",
      imagePath: french.imagePath,
      imageInLanguage: true,
      rulesText: "Piochez une carte.",
      source: "official",
    });
  });

  it("impression française sans visuel propre : image anglaise, nom et texte français", () => {
    const face = cardFace(unit, [english, { ...french, imagePath: CARD_BACK_IMAGE }], "fr", {});
    assert.equal(face.imagePath, english.imagePath);
    assert.equal(face.name, "Jackie : Welles");
    assert.equal(face.source, "official");
    assert.equal(face.imageInLanguage, false);
  });

  it("allemand : traduction du site à jour, image et nom anglais", () => {
    assert.deepEqual(cardFace(unit, [english, french], "de", translations), {
      name: "Jackie: Welles",
      imagePath: english.imagePath,
      imageInLanguage: false,
      rulesText: "Ziehe eine Karte.",
      source: "site",
    });
  });

  it("traduction périmée ou absente : texte anglais signalé", () => {
    const stale = { unit: { source: "Old text.", text: "Alter Text." } };
    assert.equal(cardFace(unit, [english], "de", stale).source, "english");
    const face = cardFace(unit, [english], "fr", {});
    assert.equal(face.rulesText, "Draw a card.");
    assert.equal(face.source, "english");
  });

  it("impression officielle sans texte : nom et image de la langue, effet anglais signalé", () => {
    const face = cardFace(unit, [english, { ...french, printedRulesText: null }], "fr", {});
    assert.deepEqual(face, {
      name: "Jackie : Welles",
      imagePath: french.imagePath,
      imageInLanguage: true,
      rulesText: "Draw a card.",
      source: "english",
    });
  });

  it("carte sans effet : rien à signaler", () => {
    assert.equal(cardFace(card({ id: "plain" }), [], "it", {}).source, "official");
  });
});

describe("paire de langues", () => {
  it("anglais ↔ français par défaut", () => {
    assert.deepEqual(DEFAULT_PREFERENCES.playLanguages, ["en", "fr"]);
  });

  it("revient au défaut si la paire mémorisée est invalide", () => {
    assert.deepEqual(normalizePreferences({ playLanguages: ["es", "en"] }).playLanguages, ["es", "en"]);
    for (const invalid of [["fr", "fr"], ["xx", "en"], ["en"], "en-fr", null]) {
      assert.deepEqual(normalizePreferences({ playLanguages: invalid }).playLanguages, ["en", "fr"]);
    }
  });

  it("choisir la langue de l'autre côté échange les deux", () => {
    assert.deepEqual(withPlayLanguage(["en", "fr"], 0, "es"), ["es", "fr"]);
    assert.deepEqual(withPlayLanguage(["en", "fr"], 1, "en"), ["fr", "en"]);
    assert.deepEqual(withPlayLanguage(["en", "fr"], 0, "fr"), ["fr", "en"]);
  });
});
