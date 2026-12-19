/**
 * Courbe de valeur dans une autre monnaie que l'€ : jours d'avant le premier relevé TCGplayer = Cardmarket
 * converti au taux du jour, puis TCGplayer ; achat converti au taux du jour d'achat ; un cache par monnaie.
 * Travaille sur une COPIE de la base SQLite (tests/helpers/db-copy.ts).
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;
type History = typeof import("../../src/lib/investment-history");
type PriceHistory = typeof import("../../src/lib/price-history");
type References = typeof import("../../src/lib/investment/reference-prices");

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let db: Awaited<ReturnType<typeof openDatabaseCopy>> | null = null;
let prisma: Prisma;
let history: History;
let ph: PriceHistory;
let references: References;
let userId: string;
let printingId: string;

const day = (ago: number) => ph.utcDayKey(ph.shiftUtcDay(ph.utcDay(), -ago));

beforeAll(async () => {
  db = await openDatabaseCopy("cptcg-history-currency-");
  prisma = db.prisma;
  history = await import("../../src/lib/investment-history");
  ph = await import("../../src/lib/price-history");
  references = await import("../../src/lib/investment/reference-prices");

  // Copie seulement : prix, taux et caches repartent de zéro.
  await prisma.priceSnapshot.deleteMany({});
  await prisma.price.deleteMany({});
  await prisma.exchangeRate.deleteMany({});
  await prisma.portfolioHistoryCache.deleteMany({});

  const set = await prisma.set.create({ data: { code: `hc-${stamp}`, name: `History Currency ${stamp}`, cardCount: 1 } });
  const id = `hc-${stamp}`;
  const card = await prisma.card.create({ data: { externalId: id, code: id, slug: id, name: "HC", displayName: "HC", canonicalName: "HC" } });
  printingId = (
    await prisma.printing.create({ data: { externalId: `${id}-p`, cardId: card.id, setId: set.id, collectorNumber: "001", language: "en" } })
  ).id;
  const [cardmarket, tcgplayer] = await Promise.all([
    prisma.priceSource.upsert({ where: { code: "cardmarket" }, update: {}, create: { code: "cardmarket", name: "Cardmarket" } }),
    prisma.priceSource.upsert({ where: { code: "tcgplayer" }, update: {}, create: { code: "tcgplayer", name: "TCGplayer" } }),
  ]);
  // Cardmarket à 10 € de J-5 à J-1 ; TCGplayer à 15 $ seulement depuis J-1. 1 € = 2 $ jusqu'à J-4, puis 1 € = 1,5 $.
  for (const ago of [5, 4, 3, 2, 1]) {
    await prisma.priceSnapshot.create({
      data: { printingId, sourceId: cardmarket.id, kind: "trend", amount: 10, currency: "EUR", day: ph.utcDay(day(ago)) },
    });
  }
  await prisma.priceSnapshot.create({
    data: { printingId, sourceId: tcgplayer.id, kind: "market", amount: 15, currency: "USD", day: ph.utcDay(day(1)) },
  });
  await prisma.exchangeRate.createMany({
    data: [
      { currency: "USD", day: ph.utcDay(day(5)), rate: 2 },
      { currency: "GBP", day: ph.utcDay(day(5)), rate: 1 },
      { currency: "USD", day: ph.utcDay(day(3)), rate: 1.5 },
      { currency: "GBP", day: ph.utcDay(day(3)), rate: 1 },
    ],
  });
  userId = (await prisma.user.create({ data: { email: `hc.${stamp}@example.com` } })).id;
  // Acheté 8 € à J-5 (1 € = 2 $ ce jour-là, soit 16 $).
  const condition = await prisma.condition.findFirstOrThrow();
  await prisma.collectionItem.create({
    data: { userId, printingId, conditionId: condition.id, quantity: 1, purchasePrice: 8, purchaseCurrency: "EUR", purchasedAt: ph.utcDay(day(5)) },
  });
});

afterAll(async () => {
  try {
    if (userId) await prisma.user.deleteMany({ where: { id: userId } });
  } finally {
    await db?.cleanup();
  }
});

describe("courbe de valeur dans la monnaie d'affichage", () => {
  it("convertit Cardmarket au taux de chaque jour avant TCGplayer, et l'achat au taux du jour d'achat", async () => {
    const usd = await history.loadPortfolioPriceHistory({ userId, currency: "USD" });
    const byDay = Object.fromEntries(usd.points.map((point) => [point.day, point]));
    assert.equal(byDay[day(5)]?.marketTotal, 20, "J-5 : 10 € × 2");
    assert.equal(byDay[day(3)]?.marketTotal, 15, "J-3 : 10 € × 1,5");
    assert.equal(byDay[day(1)]?.marketTotal, 15, "J-1 : prix TCGplayer");
    assert.equal(byDay[day(1)]?.invested, 16, "achat de 8 € au taux de J-5");
  });

  it("garde une ligne de cache par monnaie, celle en € sous l'ancienne clé", async () => {
    await history.loadPortfolioPriceHistory({ userId, currency: "EUR" });
    const scopes = (await prisma.portfolioHistoryCache.findMany({ where: { userId }, select: { scope: true } }))
      .map((row) => row.scope)
      .sort();
    assert.deepEqual(scopes, ["*|*", "*|*|USD"]);
  });

  it("donne les prix de référence dans la monnaie", async () => {
    const { prices } = await references.loadReferencePrices({ userId, days: 2, currency: "USD" });
    assert.equal(prices[printingId], 15, "référence à J-3 : Cardmarket converti (pas encore de TCGplayer)");
  });
});
