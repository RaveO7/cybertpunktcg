import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  analyzeDeck,
  cheapestPrinting,
  deckShortfall,
  deckToText,
  extensionsByCard,
  OTHER_EXTENSION,
  ownedCopiesByCard,
  ownedShare,
  parseDeckText,
  previewWithOwned,
  sideboardShortfall,
  type DeckEntry,
} from "../../src/lib/deck-rules";
import type { CardDTO, CollectionItemDTO, PrintingDTO } from "../../src/lib/types";

function card(partial: Partial<CardDTO> & { id: string }): CardDTO {
  return {
    externalId: partial.id,
    slug: partial.id,
    name: partial.id,
    subname: null,
    canonicalName: partial.name ?? partial.id,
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

function printing(id: string, cardId: string, marketPrice: string | null): PrintingDTO {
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
    cardmarketProductId: null,
    marketPrice,
    previousMarketPrice: null,
    tcgplayerPrice: null,
    previousTcgplayerPrice: null,
    tcgplayerProductId: null,
  };
}

const legends = [
  card({ id: "goro", name: "Goro Takemura", subname: "Hands Unclean", cardType: "Legend", color: "Green", ram: 2 }),
  card({ id: "saburo", name: "Saburo Arasaka", cardType: "Legend", color: "Green", ram: 2 }),
  card({ id: "yorinobu", name: "Yorinobu Arasaka", cardType: "Legend", color: "Red", ram: 2 }),
  card({ id: "goro2", name: "Goro Takemura", subname: "Vengeful Bodyguard", cardType: "Legend", color: "Green", ram: 2 }),
];
// Cartes jouables : 13 Red RAM 1, une Green RAM 4, une Red RAM 3.
const units = Array.from({ length: 13 }, (_, index) => card({ id: `u${index}`, cost: index % 8 }));
const greenBig = card({ id: "green4", color: "Green", ram: 4, cost: 7 });
const redBig = card({ id: "red3", color: "Red", ram: 3, cost: 9 });
const banned = card({ id: "banned", legality: "not-legal" });
const sealed = card({ id: "box", cardType: "Sealed", color: null, ram: null });
const all = [...legends, ...units, greenBig, redBig, banned, sealed];
const cardsById = new Map(all.map((entry) => [entry.id, entry]));

const legal: DeckEntry[] = [
  { cardId: "goro", quantity: 1 },
  { cardId: "saburo", quantity: 1 },
  { cardId: "yorinobu", quantity: 1 },
  ...units.map((unit) => ({ cardId: unit.id, quantity: 3 })),
  { cardId: "green4", quantity: 3 },
  { cardId: "u0", quantity: 0 }, // ignoré
];

describe("analyzeDeck", () => {
  it("accepte un deck légal et calcule la RAM par couleur (exemple des règles)", () => {
    const analysis = analyzeDeck(legal.filter((entry) => entry.quantity > 0), cardsById, []);
    assert.deepEqual(analysis.issues, []);
    assert.equal(analysis.valid, true);
    assert.equal(analysis.legendCount, 3);
    assert.equal(analysis.mainCount, 13 * 3 + 3);
    assert.deepEqual(analysis.ramLimits, { Green: 4, Red: 2 });
    assert.equal(analysis.curve.reduce((sum, count) => sum + count, 0), analysis.mainCount);
    assert.equal(analysis.curve[7], 3 + 3); // coût 7 (u7) + green4
  });

  it("compte les exemplaires par type et par affiliation, Legends exclues", () => {
    const byId = new Map([
      ...cardsById,
      ["merc", card({ id: "merc", tags: ["Merc", "Netrunner"] })],
      ["bd", card({ id: "bd", cardType: "Program", tags: ["Braindance"] })],
      ["arasaka", card({ id: "arasaka", cardType: "Legend", tags: ["Arasaka"] })],
    ]);
    const analysis = analyzeDeck(
      [
        { cardId: "arasaka", quantity: 1 },
        { cardId: "merc", quantity: 3 },
        { cardId: "bd", quantity: 2 },
        { cardId: "u1", quantity: 1 },
      ],
      byId,
      [],
    );
    assert.deepEqual(analysis.typeCounts, { Unit: 4, Program: 2 });
    assert.deepEqual(analysis.tagCounts, { Merc: 3, Netrunner: 3, Braindance: 2 });
  });

  it("signale Legends, taille, copies, RAM, légalité et cartes inconnues", () => {
    const analysis = analyzeDeck(
      [
        { cardId: "goro", quantity: 1 },
        { cardId: "goro2", quantity: 1 },
        { cardId: "u1", quantity: 4 },
        { cardId: "red3", quantity: 1 },
        { cardId: "banned", quantity: 1 },
        { cardId: "box", quantity: 1 },
        { cardId: "disparue", quantity: 1 },
      ],
      cardsById,
      [],
    );
    const codes = analysis.issues.map((issue) => issue.code).sort();
    assert.deepEqual(codes, ["copies", "deck-size", "legend-count", "legend-name", "not-legal", "ram", "ram", "ram", "unknown", "unknown"]);
    const ram = analysis.issues.filter((issue) => issue.code === "ram");
    // Pas de Legend Red : la limite Red est 0.
    assert.ok(ram.every((issue) => issue.code === "ram" && issue.color === "Red" && issue.limit === 0));
    assert.equal(analysis.valid, false);
  });

  it("n'applique pas la RAM tant qu'aucune Legend n'est choisie", () => {
    const analysis = analyzeDeck([{ cardId: "red3", quantity: 1 }], cardsById, []);
    assert.ok(!analysis.issues.some((issue) => issue.code === "ram"));
  });
});

describe("sideboard", () => {
  const main = legal.filter((entry) => entry.quantity > 0 && entry.cardId !== "u0");
  const withU0 = [...main, { cardId: "u0", quantity: 2 }];

  it("reste hors du compte du deck et de la RAM", () => {
    const analysis = analyzeDeck(withU0, cardsById, [
      { cardId: "u0", quantity: 1 },
      { cardId: "red3", quantity: 3 },
      { cardId: "box", quantity: 1 },
      { cardId: "goro2", quantity: 1 },
    ]);
    assert.deepEqual(analysis.issues, []);
    assert.equal(analysis.mainCount, 12 * 3 + 3 + 2);
    assert.deepEqual(
      analysis.sideboard.map((line) => line.card.id),
      ["u0", "red3"],
      "produit scellé et Legend ignorés",
    );
    assert.equal(analysis.sideboardCount, 4);
  });

  it("limite à 3 exemplaires deck et sideboard réunis", () => {
    const analysis = analyzeDeck(withU0, cardsById, [{ cardId: "u0", quantity: 2 }]);
    assert.deepEqual(analysis.issues, [{ code: "copies", cardId: "u0", name: "u0", quantity: 4 }]);
    assert.equal(analysis.valid, false);
  });

  it("signale une carte non légale du sideboard", () => {
    const analysis = analyzeDeck(withU0, cardsById, [{ cardId: "banned", quantity: 1 }]);
    assert.deepEqual(
      analysis.issues.map((issue) => issue.code),
      ["not-legal"],
    );
  });

  it("compte la possession d'abord pour le deck principal", () => {
    const u0 = cardsById.get("u0")!;
    const result = sideboardShortfall([{ card: u0, quantity: 1 }], [{ card: u0, quantity: 2 }], new Map(), new Map([["u0", 2]]));
    assert.equal(result.missingCopies, 1);
    const enough = sideboardShortfall([{ card: u0, quantity: 1 }], [{ card: u0, quantity: 2 }], new Map(), new Map([["u0", 3]]));
    assert.equal(enough.missingCopies, 0);
  });
});

describe("collection et prix", () => {
  const printings = [
    printing("p-u0-en", "u0", "1.50"),
    printing("p-u0-fr", "u0", "0.80"),
    printing("p-u1", "u1", null),
    printing("p-green4", "green4", "12.00"),
  ];
  const items = [
    { printingId: "p-u0-en", quantity: 1 },
    { printingId: "p-u0-fr", quantity: 1 },
    { printingId: "p-green4", quantity: 5 },
  ] as CollectionItemDTO[];

  it("compte les exemplaires possédés tous tirages confondus", () => {
    assert.deepEqual([...ownedCopiesByCard(items, printings)], [
      ["u0", 2],
      ["green4", 5],
    ]);
  });

  it("montre le tirage possédé (avec image, le plus d'exemplaires) plutôt que le visuel par défaut", () => {
    const withImage = (id: string, cardId: string) => ({ ...printing(id, cardId, null), imagePath: `/img/${id}.webp` });
    const catalog = [withImage("v-base", "v"), withImage("v-alt", "v"), withImage("v-promo", "v"), printing("s-noimg", "s", null), withImage("s-base", "s")];
    const preview = new Map([
      ["v", catalog[0]],
      ["s", catalog[4]],
    ]);
    const owned = [
      { printingId: "v-alt", quantity: 1 },
      { printingId: "v-promo", quantity: 2 },
      { printingId: "s-noimg", quantity: 3 },
    ] as CollectionItemDTO[];
    const result = previewWithOwned(preview, owned, catalog, "en");
    assert.equal(result.get("v")?.id, "v-promo");
    assert.equal(result.get("s")?.id, "s-base");
    assert.equal(preview.get("v")?.id, "v-base");
  });

  it("ne montre un tirage possédé que s'il est dans la langue des cartes", () => {
    const english = { ...printing("v-en", "v", null), imagePath: "/img/v-en.webp" };
    const french = { ...printing("v-fr", "v", null), language: "fr", imagePath: "/img/v-fr.webp" };
    const preview = new Map([["v", french]]);
    const owned = [{ printingId: "v-en", quantity: 4 }] as CollectionItemDTO[];
    assert.equal(previewWithOwned(preview, owned, [english, french], "fr").get("v")?.id, "v-fr");
    assert.equal(previewWithOwned(preview, owned, [english, french], "en").get("v")?.id, "v-en");
  });

  it("choisit le tirage coté le moins cher", () => {
    assert.equal(cheapestPrinting(printings.slice(0, 2))?.printing.id, "p-u0-fr");
    assert.equal(cheapestPrinting([printing("x", "u1", "0"), printing("y", "u1", null)]), null);
  });

  it("chiffre les manquants et isole les cartes non cotées", () => {
    const lines = [
      { card: cardsById.get("u0")!, quantity: 3 },
      { card: cardsById.get("u1")!, quantity: 2 },
      { card: cardsById.get("green4")!, quantity: 3 },
    ];
    const byCard = new Map<string, PrintingDTO[]>();
    for (const entry of printings) byCard.set(entry.cardId, [...(byCard.get(entry.cardId) ?? []), entry]);
    const result = deckShortfall(lines, byCard, ownedCopiesByCard(items, printings));
    assert.equal(result.totalCopies, 8);
    assert.equal(result.ownedCopies, 2 + 0 + 3);
    assert.equal(result.missingCopies, 1 + 2);
    assert.equal(result.missingCost, 0.8);
    assert.equal(result.unpricedCopies, 2);
    // Deck complet : 3 × 0,80 + 3 × 12,00 ; les 2 u1 ne sont pas cotés.
    assert.equal(Math.round(result.deckCost * 100), 3840);
    assert.equal(result.deckUnpricedCopies, 2);
    const green = result.lines.find((line) => line.card.id === "green4")!;
    assert.equal(green.missing, 0);
    assert.equal(green.cost, 0);
  });
});

describe("export et import texte", () => {
  it("aller-retour : la liste exportée se réimporte à l'identique", () => {
    const lines = analyzeDeck(legal.filter((entry) => entry.quantity > 0), cardsById, []);
    const text = deckToText([...lines.legends, ...lines.main], []);
    assert.ok(text.split("\n").includes("1 Goro Takemura: Hands Unclean"));
    const parsed = parseDeckText(text, all);
    assert.deepEqual(parsed.unmatched, []);
    const sort = (entries: DeckEntry[]) => [...entries].sort((a, b) => a.cardId.localeCompare(b.cardId));
    assert.deepEqual(sort(parsed.entries), sort(legal.filter((entry) => entry.quantity > 0)));
    assert.deepEqual(parsed.sideboard, []);
  });

  it("aller-retour avec sideboard", () => {
    const analysis = analyzeDeck(legal.filter((entry) => entry.quantity > 0), cardsById, [
      { cardId: "red3", quantity: 2 },
      { cardId: "banned", quantity: 1 },
    ]);
    const text = deckToText([...analysis.legends, ...analysis.main], analysis.sideboard);
    assert.ok(text.endsWith("\n\nSideboard:\n1 banned\n2 red3") || text.endsWith("\n\nSideboard:\n2 red3\n1 banned"));
    const parsed = parseDeckText(text, all);
    assert.deepEqual(parsed.unmatched, []);
    assert.equal(parsed.entries.length, 3 + 13 + 1);
    assert.deepEqual(
      [...parsed.sideboard].sort((a, b) => a.cardId.localeCompare(b.cardId)),
      [
        { cardId: "banned", quantity: 1 },
        { cardId: "red3", quantity: 2 },
      ],
    );
  });

  it("en-têtes de sideboard, Legend refusée et plafond de 7", () => {
    const parsed = parseDeckText(["3 u1", "", "RÉSERVE", "3 u2", "Saburo Arasaka", "3 u3", "3 u4"].join("\n"), all);
    assert.deepEqual(parsed.entries, [{ cardId: "u1", quantity: 3 }]);
    assert.deepEqual(parsed.sideboard, [
      { cardId: "u2", quantity: 3 },
      { cardId: "u3", quantity: 3 },
      { cardId: "u4", quantity: 1 },
    ]);
    assert.deepEqual(parsed.unmatched, ["Saburo Arasaka"]);
    // Plus de 3 exemplaires d'une carte (une ligne ou plusieurs) : ramené à 3.
    assert.deepEqual(parseDeckText("Sideboard\n5 u6\n1 u7\n2 u7\n1 u7", all).sideboard, [
      { cardId: "u6", quantity: 3 },
      { cardId: "u7", quantity: 3 },
    ]);
    for (const header of ["Sideboard:", "side", "Side :"]) {
      assert.deepEqual(parseDeckText(`${header}\n1 u5`, all).sideboard, [{ cardId: "u5", quantity: 1 }], header);
    }
  });

  it("formats tolérés, noms ambigus et produits scellés refusés", () => {
    const parsed = parseDeckText(
      ["Legends:", "// commentaire", "2x u3", "u3", "Saburo Arasaka", "Goro Takemura", "Goro Takemura — Vengeful Bodyguard", "1 box", "12 u4"].join(
        "\n",
      ),
      all,
    );
    assert.deepEqual(parsed.unmatched, ["Goro Takemura", "1 box"]);
    assert.deepEqual(parsed.entries, [
      { cardId: "u3", quantity: 3 },
      { cardId: "saburo", quantity: 1 },
      { cardId: "goro2", quantity: 1 },
      { cardId: "u4", quantity: 9 },
    ]);
  });
});

describe("extensionsByCard", () => {
  it("rattache extensions, versions FR et produits liés au bloc ; le reste va dans « Autres »", () => {
    const result = extensionsByCard([
      { cardId: "booster", setCode: "welcometonightcitybeta" },
      { cardId: "fr", setCode: "welcometonightcityretail-fr" },
      { cardId: "starter", setCode: "embracingpowerretailstarterdeck" },
      { cardId: "promo", setCode: "PRM01" },
      { cardId: "inconnue", setCode: "set2-nouveau" },
      { cardId: "mixte", setCode: "set2-nouveau" },
      { cardId: "mixte", setCode: "welcometonightcityretail" },
    ]);
    const names = (cardId: string) => [...result.get(cardId)!];
    for (const cardId of ["booster", "fr", "starter", "promo", "mixte"]) assert.deepEqual(names(cardId), ["Welcome to Night City"]);
    assert.deepEqual(names("inconnue"), [OTHER_EXTENSION]);
  });
});

describe("ownedShare", () => {
  it("part possédée pour la barre et le grisé, null pour un deck vide", () => {
    assert.equal(ownedShare({ ownedCopies: 10, totalCopies: 40 }), 0.25);
    assert.equal(ownedShare({ ownedCopies: 40, totalCopies: 40 }), 1);
    assert.equal(ownedShare({ ownedCopies: 0, totalCopies: 0 }), null);
  });
});
