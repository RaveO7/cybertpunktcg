/**
 * Import des sources complémentaires (taux BCE, prix TCGplayer via TCGCSV, prix CardNexus) écrit en base.
 * Travaille sur une COPIE de la base SQLite (tests/helpers/db-copy.ts) ; le réseau est simulé
 * (fetch remplacé), aucun appel réel à la BCE, à TCGCSV ni à CardNexus.
 */
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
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
  vi.unstubAllEnvs();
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

describe("prix CardNexus", () => {
  const API_KEY = "cle-de-test";
  const CARDMARKET_ID = 812345;
  const FILE_HOST = "https://fichiers.example.com";

  /** Simule l'API CardNexus ; `low` = prix EU des annonces anglaises, null = aucune annonce. */
  function stubCardnexus({ low, status = 200, cardmarketId = CARDMARKET_ID }: { low: number | null; status?: number; cardmarketId?: number }) {
    const calls: { url: string; authorization: string | null }[] = [];
    const file = (records: unknown[]) => new Response(gzipSync(records.map((record) => JSON.stringify(record)).join("\n")));
    vi.stubEnv("CARDNEXUS_API_KEY", API_KEY);
    vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, authorization: new Headers(init?.headers).get("authorization") });
      const feed = (name: string) => Response.json({ url: `${FILE_HOST}/${name}?signature=secrete`, lastRefreshedAt: "2026-12-20T03:00:00.000Z" });
      if (url.startsWith("https://public-api.cardnexus.com/") && status !== 200) return new Response("", { status });
      if (url.endsWith("/v1/games")) return Response.json({ data: [{ id: "mtg", name: "Magic" }, { id: "cp", name: "Cyberpunk TCG" }] });
      if (url.endsWith("/v1/feeds/cp/catalog")) return feed("catalog");
      if (url.endsWith("/v1/feeds/cp/prices")) return feed("prices");
      if (url.startsWith(`${FILE_HOST}/catalog`)) {
        return file([{ id: 1, externalIds: { cardmarket: [{ finish: "Standard", id: cardmarketId }] } }, { id: 2, externalIds: null }]);
      }
      if (url.startsWith(`${FILE_HOST}/prices`)) {
        const byCondition = { NM: { byLanguage: { en: { low } } } };
        return file(low == null ? [] : [{ productId: 1, pricesByFinish: { Standard: { cardnexus: { regions: { eu: { byCondition } } } } } }]);
      }
      return new Response("", { status: 404 });
    });
    return calls;
  }

  let frenchPrintingId: string;

  const cardnexusRows = () => prisma.price.findMany({ where: { source: { code: "cardnexus" } } });

  beforeAll(async () => {
    const { cardId, setId } = await prisma.printing.update({ where: { id: printingId }, data: { cardmarketProductId: CARDMARKET_ID } });
    const french = await prisma.printing.create({
      data: { externalId: `tcg-${stamp}-fr`, cardId, setId, collectorNumber: "007", language: "fr", cardmarketProductId: CARDMARKET_ID },
    });
    frenchPrintingId = french.id;
  });

  it("enregistre le prix de la langue de l'impression, daté du fichier, et l'expose dans le catalogue", async () => {
    stubCardnexus({ low: 1.2 });
    const result = await importSecondarySources(prisma);
    assert.deepEqual(result.cardnexus, { status: "imported", report: { productsRead: 2, printingsLinked: 2, printingsPriced: 1 } });
    const rows = await cardnexusRows();
    assert.deepEqual(rows.map((row) => [row.printingId, Number(row.amount), row.currency]), [[printingId, 1.2, "EUR"]]);

    const { loadCatalog } = await import("../../src/lib/catalog");
    const { printings } = await loadCatalog();
    assert.deepEqual(printings.find((printing) => printing.id === printingId)?.cardnexusPrice, { amount: "1.2", day: "2026-12-20" });
    assert.equal(printings.find((printing) => printing.id === frenchPrintingId)?.cardnexusPrice, undefined);
  });

  it("n'envoie la clé qu'à l'API CardNexus", async () => {
    const calls = stubCardnexus({ low: 1.2 });
    await importSecondarySources(prisma);
    const withKey = calls.filter((call) => call.authorization?.includes(API_KEY));
    assert.equal(withKey.length, 3);
    assert.ok(withKey.every((call) => call.url.startsWith("https://public-api.cardnexus.com/v1/")));
  });

  it("garde les derniers prix connus si l'API refuse ou si aucun produit n'est relié, sans écrire la clé dans les journaux", async () => {
    const logged: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args.map(String).join(" ")));
    try {
      stubCardnexus({ low: 9, status: 403 });
      assert.equal((await importSecondarySources(prisma)).cardnexus.status, "error");
      stubCardnexus({ low: 9, cardmarketId: 1 });
      assert.equal((await importSecondarySources(prisma)).cardnexus.status, "error");
    } finally {
      spy.mockRestore();
    }
    assert.deepEqual((await cardnexusRows()).map((row) => Number(row.amount)), [1.2]);
    assert.ok(logged.some((line) => line.includes("import-cardnexus")));
    assert.ok(logged.every((line) => !line.includes(API_KEY) && !line.includes("signature=")));
  });

  it("retire le prix d'une carte qui n'a plus d'annonce", async () => {
    stubCardnexus({ low: null });
    assert.equal((await importSecondarySources(prisma)).cardnexus.status, "imported");
    assert.equal((await cardnexusRows()).length, 0);
  });

  it("ignore CardNexus sans clé, sans l'appeler", async () => {
    const calls = stubCardnexus({ low: 1.2 });
    vi.stubEnv("CARDNEXUS_API_KEY", "");
    assert.deepEqual((await importSecondarySources(prisma)).cardnexus, { status: "skipped" });
    assert.ok(calls.every((call) => !call.url.includes("cardnexus")));
  });
});
