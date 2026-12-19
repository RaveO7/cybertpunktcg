import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { GUIDE_DETAIL_KINDS, type GuideDetailKind } from "../../src/lib/cardmarket/parse";
import { loadCatalog, loadCollection } from "../../src/lib/catalog";
import { deleteCollectionLine, saveCollectionLine } from "../../src/lib/collection-mutate";
import { aggregateCollection, computeProgress } from "../../src/lib/cards/collection-stats";
import { defaultFilters, filterPrintings } from "../../src/lib/cards/filters";
import { prisma } from "../../src/lib/prisma";
import { MAIN_SET_CODE } from "../../src/lib/reference-data";
import { assertFullCatalog } from "../helpers/catalog";

const userId = `verifyuser-${Date.now().toString(36)}`;

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
});

// Invariants du vrai catalogue (import local, ou instantané tests/fixtures chargé en CI).
describe("catalogue importé", () => {
  beforeAll(assertFullCatalog);

  it("les prix Cardmarket correspondent au catalogue", async () => {
    const catalog = await loadCatalog();
    const prices = await prisma.price.findMany({ include: { source: true } });
    const trendPrinting = new Set(prices.filter((price) => price.kind === "trend").map((price) => price.printingId));
    for (const price of prices) {
      assert.ok(Number(price.amount) > 0);
      const printing = catalog.printings.find((item) => item.id === price.printingId);
      if (price.source.code === "tcgplayer") {
        assert.equal(price.kind, "market");
        assert.equal(price.currency, "USD");
        assert.equal(Number(printing?.tcgplayerPrice), Number(price.amount));
        continue;
      }
      assert.equal(price.source.code, "cardmarket");
      if (price.kind === "trend") {
        assert.equal(Number(printing?.marketPrice), Number(price.amount));
        continue;
      }
      // Prix bas / moyens du guide : seulement pour une impression cotée.
      assert.ok(GUIDE_DETAIL_KINDS.includes(price.kind as GuideDetailKind), `kind inattendu : ${price.kind}`);
      assert.ok(trendPrinting.has(price.printingId));
      assert.equal(Number(printing?.priceGuide?.[price.kind as GuideDetailKind]), Number(price.amount));
    }
    assert.equal(catalog.hasPrices, prices.some((price) => price.kind === "trend" || price.kind === "market"));
    // Taux BCE : un par jour coté, triés, chacun avec les deux devises.
    const days = (catalog.exchangeRates ?? []).map((rate) => rate.day);
    assert.deepEqual(days, [...days].sort());
    for (const rate of catalog.exchangeRates ?? []) assert.ok(rate.usd > 0 && rate.gbp > 0);
    assert.ok(catalog.cards.length >= 140);
    assert.ok(catalog.printings.length >= 600);
  });

  it("un tirage FR coté porte le prix toutes langues de son jumeau EN", async () => {
    const catalog = await loadCatalog();
    // Le guide Cardmarket n'a qu'un prix par produit, toutes langues confondues : le tirage FR reprend
    // celui du tirage EN de même carte et même numéro. La garantie beta/retail (pas de productId
    // partagé) est vérifiée contre le guide dans cardmarket.test.ts.
    const enByKey = new Map(
      catalog.printings
        .filter((printing) => !printing.setCode.endsWith("-fr"))
        .map((printing) => [`${printing.setCode}|${printing.cardId}|${printing.collectorNumber}`, printing]),
    );
    const frPriced = catalog.printings.filter(
      (printing) => printing.setCode.endsWith("-fr") && printing.marketPrice != null && !printing.externalId.startsWith("cardmarket:"),
    );
    for (const printing of frPriced) {
      const twin = enByKey.get(`${printing.setCode.slice(0, -"-fr".length)}|${printing.cardId}|${printing.collectorNumber}`);
      assert.ok(twin, `FR price without EN twin: ${printing.setCode} ${printing.collectorNumber}`);
      assert.equal(Number(printing.marketPrice), Number(twin.marketPrice));
    }
    const finishes = new Set(catalog.printings.map((printing) => printing.officialFinish).filter(Boolean));
    assert.equal(finishes.size, 0);
  });

  it("enregistre, compte et filtre une collection réelle", async () => {
    await prisma.user.create({ data: { id: userId, displayName: "Vérification" } });
    const catalog = await loadCatalog();
    const streetkid = catalog.cards.find((card) => card.externalId === "81a8dec7-9541-4020-93e1-7d798a57dcbc");
    assert.ok(streetkid);
    assert.equal(streetkid.canonicalName, "V — Streetkid");

    const retail = catalog.printings.filter(
      (printing) => printing.setCode === MAIN_SET_CODE && printing.language === "en",
    );
    assert.ok(retail.length > 100);
    const target = retail.find((printing) => printing.cardId === streetkid.id);
    assert.ok(target);
    await saveCollectionLine(userId, { printingId: target.id, conditionCode: "NM", quantity: 5, mode: "set" });
    await saveCollectionLine(userId, { printingId: target.id, conditionCode: "LP", quantity: 1, mode: "add" });

    const items = await loadCollection(userId);
    const agg = aggregateCollection(items);
    const one = computeProgress([target], agg);
    assert.equal(one.uniqueOwned, 1);
    assert.equal(one.totalCopies, 6);
    assert.equal(one.duplicates, 1);
    assert.equal(one.missing, 0);

    const main = computeProgress(retail, agg);
    assert.equal(main.uniqueOwned, 1);
    assert.equal(main.missing, retail.length - 1);
    assert.equal(main.totalCopies, 6);

    const cards = new Map(catalog.cards.map((card) => [card.id, card]));
    const missing = filterPrintings(retail, cards, agg, { ...defaultFilters(), set: MAIN_SET_CODE, collection: "missing" });
    assert.equal(missing.length, retail.length - 1);
    assert.equal(missing.some((printing) => printing.id === target.id), false);

    const owned = filterPrintings(retail, cards, agg, {
      ...defaultFilters(),
      set: MAIN_SET_CODE,
      language: "en",
      collection: "owned",
      condition: "LP",
    });
    assert.deepEqual(owned.map((printing) => printing.id), [target.id]);

    for (const item of items) await deleteCollectionLine(userId, item.id);
    assert.equal((await loadCollection(userId)).length, 0);
  });
});
