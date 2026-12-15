// Starter decks résolus dans le vrai catalogue (lecture seule) : chaque liste doit donner un deck complet.
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { DECK_RULES, isLegend } from "../../src/lib/deck-rules";
import { PRECON_LISTS } from "../../src/lib/precon-decks/lists";
import { getPreconDeck, listPreconDecks } from "../../src/lib/precon-decks/read";
import { prisma } from "../../src/lib/prisma";
import { assertFullCatalog } from "../helpers/catalog";

afterAll(async () => {
  await prisma.$disconnect();
});

describe("decks préconstruits", () => {
  beforeAll(assertFullCatalog);

  it("chaque starter deck se résout en 3 Legends et 40 cartes", async () => {
    const decks = await listPreconDecks(prisma, "en");
    assert.deepEqual(
      decks.map((deck) => deck.id),
      PRECON_LISTS.map((list) => list.id),
    );
    const cards = await prisma.card.findMany({
      where: { id: { in: decks.flatMap((deck) => deck.cards.map((line) => line.cardId)) } },
      select: { id: true, cardType: true },
    });
    const legendIds = new Set(cards.filter(isLegend).map((card) => card.id));
    for (const deck of decks) {
      const legends = deck.cards.filter((line) => legendIds.has(line.cardId));
      const main = deck.cards.filter((line) => !legendIds.has(line.cardId));
      assert.equal(deck.legends.length, 3, deck.name);
      assert.equal(legends.reduce((sum, line) => sum + line.quantity, 0), 3, deck.name);
      assert.equal(main.reduce((sum, line) => sum + line.quantity, 0), 40, deck.name);
      assert.ok(main.every((line) => line.quantity <= DECK_RULES.maxCopies), deck.name);
    }
  });

  it("page d'un starter : 20 cartes avec visuel ; identifiant inconnu : null", async () => {
    const detail = await getPreconDeck(prisma, "the-heist", "en");
    assert.ok(detail);
    assert.equal(detail.lines.length, 20);
    assert.equal(detail.lines.reduce((sum, line) => sum + line.quantity, 0), 43);
    assert.ok(detail.lines.every((line) => line.imagePath));
    assert.equal(await getPreconDeck(prisma, "deck-inconnu", "en"), null);
  });

  it("visuels dans la langue des cartes de l'interface", async () => {
    const [english, french] = await Promise.all([getPreconDeck(prisma, "the-heist", "en"), getPreconDeck(prisma, "the-heist", "fr")]);
    assert.ok(english && french);
    const languageOf = new Map(
      (await prisma.printing.findMany({ where: { isActive: true }, select: { imagePath: true, language: true } })).map((printing) => [
        printing.imagePath,
        printing.language,
      ]),
    );
    assert.ok(english.lines.every((line) => languageOf.get(line.imagePath) === "en"));
    assert.ok(french.lines.some((line) => languageOf.get(line.imagePath) === "fr"));
    assert.ok(french.legends.some((legend) => languageOf.get(legend.imagePath) === "fr"));
  });
});
