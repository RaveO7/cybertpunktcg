import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { DeckLine } from "../../src/lib/deck-rules";
import { deckColors, EMPTY_DECK_FILTER, groupDeckLines, matchesDeckFilter, toggleValue } from "../../src/lib/deck-view";
import type { CardDTO } from "../../src/lib/types";

function card(id: string, partial: Partial<CardDTO>): CardDTO {
  return {
    id,
    externalId: id,
    slug: id,
    name: id,
    subname: null,
    canonicalName: id,
    rulesText: null,
    flavorText: null,
    color: "Red",
    cardType: "Unit",
    isEddiable: null,
    cost: 2,
    power: 2,
    ram: 1,
    tags: [],
    keywords: [],
    ...partial,
  };
}

const line = (id: string, partial: Partial<CardDTO>): DeckLine => ({ card: card(id, partial), quantity: 1 });
const ids = (lines: DeckLine[]) => lines.map((entry) => entry.card.id);

const lines = [
  line("red4", { color: "Red", cost: 4 }),
  line("red2", { color: "Red", cost: 2, cardType: "Gear" }),
  line("green4", { color: "Green", cost: 4, cardType: "Program" }),
  line("blue9", { color: "Blue", cost: 9 }),
  line("free", { color: null, cost: null, cardType: "Token" }),
];
const keep = (filter: typeof EMPTY_DECK_FILTER) => ids(lines.filter((entry) => matchesDeckFilter(entry.card, filter)));

describe("matchesDeckFilter", () => {
  it("sans filtre, garde tout", () => {
    assert.deepEqual(keep(EMPTY_DECK_FILTER), ["red4", "red2", "green4", "blue9", "free"]);
  });

  it("combine les critères par ET et les valeurs d'un critère par OU", () => {
    assert.deepEqual(keep({ ...EMPTY_DECK_FILTER, colors: ["Red"], costs: [4] }), ["red4"]);
    assert.deepEqual(keep({ ...EMPTY_DECK_FILTER, colors: ["Red", "Green"] }), ["red4", "red2", "green4"]);
    assert.deepEqual(keep({ ...EMPTY_DECK_FILTER, costs: [4], types: ["Program"] }), ["green4"]);
  });

  it("range les coûts de 7 et plus dans la colonne 7+ et écarte les cartes sans coût", () => {
    assert.deepEqual(keep({ ...EMPTY_DECK_FILTER, costs: [7] }), ["blue9"]);
  });
});

describe("groupDeckLines", () => {
  it("regroupe par couleur dans l'ordre du jeu, puis les cartes sans couleur", () => {
    const groups = groupDeckLines(lines, "color");
    assert.deepEqual(groups.map((group) => group.value), ["Red", "Green", "Blue", null]);
    assert.deepEqual(ids(groups[0].lines), ["red4", "red2"]);
  });

  it("regroupe par coût croissant, 7+ et sans coût en dernier", () => {
    assert.deepEqual(groupDeckLines(lines, "cost").map((group) => group.value), [2, 4, 7, null]);
  });

  it("regroupe par type, les types inconnus dans « Autres »", () => {
    assert.deepEqual(groupDeckLines(lines, "type").map((group) => group.value), ["Unit", "Gear", "Program", null]);
  });
});

describe("outils", () => {
  it("deckColors suit l'ordre du jeu", () => {
    assert.deepEqual(deckColors(lines), ["Red", "Green", "Blue"]);
  });

  it("toggleValue ajoute puis retire", () => {
    assert.deepEqual(toggleValue([4], 2), [4, 2]);
    assert.deepEqual(toggleValue([4, 2], 4), [2]);
  });
});
