/**
 * Import des sources complémentaires (taux BCE, prix TCGplayer via TCGCSV) écrit en base.
 * Travaille sur une COPIE de la base SQLite (tests/helpers/db-copy.ts) ; le réseau est simulé
 * (fetch remplacé), aucun appel réel à la BCE ni à TCGCSV.
 */
import assert from "node:assert/strict";
import { afterAll, afterEach, beforeAll, describe, it, vi } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;
type Secondary = typeof import("../../src/lib/price-import/secondary-sources");
type PriceHistory = typeof import("../../src/lib/price-history");

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const SET_NAME = `TCG Fixture ${stamp}`;
const GROUP_ID = 990001;

let db: Awaited<ReturnType<typeof openDatabaseCopy>> | null = null;
let prisma: Prisma;
let importSecondarySources: Secondary["importSecondarySources"];
let ph: PriceHistory;
let printingId: string;

const ecbCsv = [
  "KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE",
  "EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2026-12-10,1.17",
  "EXR.D.GBP.EUR.SP00.A,D,GBP,EUR,SP00,A,2026-12-10,0.83",
].join("\n");

/** Simule BCE et TCGCSV ; `tcgplayerUp: false` = TCGCSV en panne. */
function stubNetwork({ marketPrice, tcgplayerUp = true }: { marketPrice: number; tcgplayerUp?: boolean }) {
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = String(input);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url.startsWith("https://data-api.ecb.europa.eu/")) return new Response(ecbCsv, { status: 200 });
    if (!url.startsWith("https://tcgcsv.com/")) return new Response("", { status: 404 });
    if (!tcgplayerUp) return new Response("", { status: 503 });
    if (url.endsWith("/groups")) return json({ success: true, results: [{ groupId: GROUP_ID, name: SET_NAME }] });
    if (url.endsWith(`/${GROUP_ID}/products`)) {
      return json({
        success: true,
        results: [{ productId: 5001, name: "Fixture Card (Rare)", extendedData: [{ name: "Number", value: "007" }] }],
      });
    }
    if (url.endsWith(`/${GROUP_ID}/prices`)) {
      return json({ success: true, results: [{ productId: 5001, marketPrice, subTypeName: "Normal" }] });
    }
    return new Response("", { status: 404 });
  });
}

async function tcgPrice() {
  return prisma.price.findFirst({ where: { printingId, source: { code: "tcgplayer" } } });
}

beforeAll(async () => {
  db = await openDatabaseCopy("cptcg-secondary-sources-");
  prisma = db.prisma;
  ({ importSecondarySources } = await import("../../src/lib/price-import/secondary-sources"));
  ph = await import("../../src/lib/price-history");

  // Copie seulement : catalogue existant hors jeu, prix et taux repartis de zéro.
  await prisma.printing.updateMany({ data: { isActive: false } });
  await prisma.priceSnapshot.deleteMany({});
  await prisma.price.deleteMany({});
  await prisma.exchangeRate.deleteMany({});

  const set = await prisma.set.create({ data: { code: `tcg-fixture-${stamp}`, name: SET_NAME, cardCount: 1 } });
  const id = `tcg-${stamp}`;
  const card = await prisma.card.create({
    data: { externalId: id, code: id, slug: id, name: "Fixture Card", displayName: "Fixture Card", canonicalName: "Fixture Card" },
  });
  printingId = (
    await prisma.printing.create({
      data: { externalId: `${id}-p`, cardId: card.id, setId: set.id, collectorNumber: "007", language: "en" },
    })
  ).id;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await db?.cleanup();
});

describe("taux de la BCE", () => {
  it("enregistre les taux et reste idempotent", async () => {
    stubNetwork({ marketPrice: 1 });
    const first = await importSecondarySources(prisma);
    const second = await importSecondarySources(prisma);
    assert.equal(first.exchangeRates.status, "imported");
    assert.equal(second.exchangeRates.status, "imported");
    const rows = await prisma.exchangeRate.findMany({ orderBy: { currency: "asc" } });
    assert.deepEqual(
      rows.map((row) => [row.currency, ph.utcDayKey(row.day), Number(row.rate)]),
      [["GBP", "2026-12-10", 0.83], ["USD", "2026-12-10", 1.17]],
    );
  });
});

describe("prix TCGplayer", () => {
  it("enregistre prix, produit et historique en USD, puis le prix précédent le lendemain", async () => {
    await prisma.priceSnapshot.deleteMany({});
    await prisma.price.deleteMany({});
    stubNetwork({ marketPrice: 1 });
    const day1 = await importSecondarySources(prisma);
    assert.equal(day1.tcgplayer.status, "imported");
    const price1 = await tcgPrice();
    assert.ok(price1);
    assert.equal(Number(price1.amount), 1);
    assert.equal(price1.currency, "USD");
    assert.equal(price1.previousAmount, null);
    const printing = await prisma.printing.findUniqueOrThrow({ where: { id: printingId } });
    assert.equal(printing.tcgplayerProductId, 5001);

    // « Le lendemain » : le point d'hier recule d'un jour.
    const snapshot = await prisma.priceSnapshot.findFirstOrThrow({ where: { printingId } });
    await prisma.priceSnapshot.update({ where: { id: snapshot.id }, data: { day: ph.shiftUtcDay(snapshot.day, -1) } });
    stubNetwork({ marketPrice: 1.2 });
    await importSecondarySources(prisma);
    const price2 = await tcgPrice();
    assert.equal(Number(price2?.amount), 1.2);
    assert.equal(Number(price2?.previousAmount), 1);
    const history = await prisma.priceSnapshot.findMany({ where: { printingId }, orderBy: { day: "asc" } });
    assert.deepEqual(history.map((row) => [Number(row.amount), row.currency]), [[1, "USD"], [1.2, "USD"]]);
  });

  it("garde les derniers prix connus quand TCGCSV est en panne, sans bloquer la BCE", async () => {
    const before = await tcgPrice();
    stubNetwork({ marketPrice: 9, tcgplayerUp: false });
    const result = await importSecondarySources(prisma);
    assert.equal(result.tcgplayer.status, "error");
    assert.equal(result.exchangeRates.status, "imported");
    const after = await tcgPrice();
    assert.equal(Number(after?.amount), Number(before?.amount));
  });
});
