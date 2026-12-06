import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import {
  assignmentCoverage,
  DISTINCT_MARKET_SET_PAIRS,
  findSharedProductClones,
  languageMarketSetPairs,
  languageTwinAssignments,
  RETAIL_PRICE_PROPAGATION,
} from "../../src/lib/cardmarket/clones";
import { matchCardmarketPrices } from "../../src/lib/cardmarket/match";
import { parsePriceFile, parseProductFile } from "../../src/lib/cardmarket/parse";
import type { LocalPrinting } from "../../src/lib/cardmarket/types";
import { prisma } from "../../src/lib/prisma";
import { assertFullCatalog } from "../helpers/catalog";

// Le guide de prix qui correspond à la base : le cache local de l'import (data/), sinon
// l'instantané chargé en CI par tests/fixtures/seed-ci.ts (tests/fixtures/cardmarket/).
const LOCAL = path.join(process.cwd(), "data", "cardmarket");
const CACHE = existsSync(path.join(LOCAL, "price_guide_23.json"))
  ? LOCAL
  : path.join(process.cwd(), "tests", "fixtures", "cardmarket");
const PRODUCTS = path.join(CACHE, "products_singles_23.json");
const GUIDE = path.join(CACHE, "price_guide_23.json");

afterAll(async () => {
  await prisma.$disconnect();
});

describe("prix Cardmarket du catalogue", () => {
  let products: ReturnType<typeof parseProductFile>;
  let trends: ReturnType<typeof parsePriceFile>;
  let locals: LocalPrinting[];
  let report: ReturnType<typeof matchCardmarketPrices>;
  let languagePairs: ReturnType<typeof languageMarketSetPairs>;
  let coverage: ReturnType<typeof assignmentCoverage>;
  let byId: Map<string, (typeof report.assignments)[number]>;
  // Ce que l'import écrit : l'association du matcher plus les jumeaux FR (prix toutes langues).
  let written: typeof report.assignments;
  let writtenById: typeof byId;

  beforeAll(async () => {
    await assertFullCatalog();
    products = parseProductFile(readFileSync(PRODUCTS, "utf8"));
    trends = parsePriceFile(readFileSync(GUIDE, "utf8"));
    const [sets, printings] = await Promise.all([
      prisma.set.findMany({ select: { code: true, name: true } }),
      prisma.printing.findMany({
        where: { isActive: true, NOT: { externalId: { startsWith: "cardmarket:" } } },
        select: {
          id: true,
          collectorNumber: true,
          set: { select: { code: true } },
          card: { select: { canonicalName: true } },
        },
      }),
    ]);
    locals = printings.map((printing) => ({
      id: printing.id,
      setCode: printing.set.code,
      collectorNumber: printing.collectorNumber,
      name: printing.card.canonicalName,
    }));
    report = matchCardmarketPrices(products, trends, sets, locals);
    languagePairs = languageMarketSetPairs(locals.map((printing) => printing.setCode));
    coverage = assignmentCoverage(report.assignments);
    byId = new Map(report.assignments.map((row) => [row.printingId, row]));
    written = [...report.assignments, ...languageTwinAssignments(report.assignments, locals)];
    writtenById = new Map(written.map((row) => [row.printingId, row]));
  });

  it("les tirages FR reprennent le prix de leur jumeau EN", () => {
    const frPriced = written.filter((row) => !byId.has(row.printingId));
    assert.ok(frPriced.length > 0, "expected FR twins to receive the all-languages price");
    const localById = new Map(locals.map((printing) => [printing.id, printing]));
    for (const row of frPriced) {
      assert.ok(localById.get(row.printingId)?.setCode.endsWith("-fr"));
      assert.equal(row.amount, trends.get(row.productId)?.toFixed(2));
    }
  });

  it("aucune propagation de prix configurée", () => {
    assert.deepEqual(Object.keys(RETAIL_PRICE_PROPAGATION), []);
  });

  it("le rapport compte exactement les prix du guide présents au catalogue", () => {
    const catalogProductIds = new Set(products.map((product) => product.idProduct));
    let guidePricesInCatalog = 0;
    for (const productId of trends.keys()) {
      if (catalogProductIds.has(productId)) guidePricesInCatalog += 1;
    }
    assert.equal(
      guidePricesInCatalog,
      report.pricedProducts,
      "pricedProducts must equal Cardmarket guide rows that exist in the singles catalog",
    );
    assert.equal(
      products.filter((product) => trends.has(product.idProduct)).length,
      report.pricedProducts,
    );
  });

  it("chaque prix vient d'un productId distinct, sans clonage", () => {
    assert.equal(
      coverage.cloneExtra,
      0,
      `cloned Cardmarket productIds detected: ${coverage.reusedProductIds.join(", ")}`,
    );
    assert.equal(
      coverage.assignments,
      coverage.uniqueProducts,
      "each assigned price must come from a distinct Cardmarket productId (no cloning)",
    );
    assert.equal(coverage.assignments, coverage.uniquePrintings, "one price row per printing");
    assert.equal(
      coverage.assignments,
      report.matchedProducts,
      "matchedProducts must equal written assignments when cloning is disabled",
    );
    assert.ok(
      coverage.uniqueProducts <= report.pricedProducts,
      "cannot assign more unique products than the price guide provides for this catalog",
    );
    assert.ok(
      coverage.uniqueProducts + report.unknownExpansionProducts <= report.pricedProducts,
      "assigned + unknown-expansion guide rows cannot exceed the catalog guide total",
    );

    // Every written assignment must come from the guide with the same trend amount.
    for (const assignment of report.assignments) {
      const trend = trends.get(assignment.productId);
      assert.ok(trend != null, `assignment productId ${assignment.productId} missing from price guide`);
      assert.equal(
        assignment.amount,
        trend.toFixed(2),
        `amount drift for productId ${assignment.productId}`,
      );
    }
  });

  it("aucun productId partagé entre jumeaux beta/retail ou EN/FR", () => {
    assert.ok(languagePairs.length > 0, "expected at least one EN/FR set twin in the catalog");
    const forbidden = findSharedProductClones(report.assignments, locals);
    assert.equal(
      forbidden.length,
      0,
      `forbidden shared Cardmarket productIds: ${forbidden
        .map((row) => `${row.name} ${row.leftSetCode}/${row.rightSetCode}#${row.productId}`)
        .join("; ")}`,
    );
    const pricedBySet = new Map<string, number>();
    for (const printing of locals) {
      if (!byId.has(printing.id)) continue;
      pricedBySet.set(printing.setCode, (pricedBySet.get(printing.setCode) ?? 0) + 1);
    }

    assert.ok((pricedBySet.get("welcometonightcitybeta") ?? 0) > 0);
    assert.ok((pricedBySet.get("boxtoppersbeta") ?? 0) > 0);
    for (const [beta, retail] of DISTINCT_MARKET_SET_PAIRS) {
      const shared = findSharedProductClones(report.assignments, locals, [[beta, retail]]);
      assert.equal(shared.length, 0, `${beta}/${retail} still share productIds`);
    }
    for (const [en, fr] of languagePairs) {
      const shared = findSharedProductClones(report.assignments, locals, [[en, fr]]);
      assert.equal(shared.length, 0, `${en}/${fr} language twins must not share productIds`);
    }
  });

  it("la base reflète exactement l'association, sans fuite de prix", async () => {
    const sealedPrintings = await prisma.printing.findMany({
      where: { externalId: { startsWith: "cardmarket:" } },
      select: { id: true },
    });
    const sealedIds = new Set(sealedPrintings.map((row) => row.id));
    const dbPrices = await prisma.price.findMany({
      where: { kind: "trend", source: { code: "cardmarket" } },
      select: { printingId: true, amount: true },
    });
    const dbSingles = dbPrices.filter((row) => !sealedIds.has(row.printingId));
    assert.equal(
      dbSingles.length,
      written.length,
      `DB singles prices (${dbSingles.length}) must equal matched assignments + FR twins (${written.length}) — cloning or missed imports`,
    );
    assert.equal(
      new Set(dbSingles.map((row) => row.printingId)).size,
      dbSingles.length,
      "DB must not store duplicate prices for the same singles printing",
    );

    for (const row of dbSingles) {
      const expected = writtenById.get(row.printingId);
      assert.ok(expected, `DB price without match assignment for printing ${row.printingId}`);
      assert.equal(Number(row.amount.toString()), Number(expected.amount));
    }

    // Unmatched distinct-market / language printings must not keep orphan prices or snapshots.
    for (const setCode of new Set([
      ...DISTINCT_MARKET_SET_PAIRS.flatMap(([beta, retail]) => [beta, retail]),
      ...languagePairs.flatMap(([en, fr]) => [en, fr]),
    ])) {
      const matchedIds = new Set(
        locals.filter((printing) => printing.setCode === setCode && writtenById.has(printing.id)).map((printing) => printing.id),
      );
      const rows = await prisma.printing.findMany({
        where: { set: { code: setCode }, isActive: true },
        select: {
          id: true,
          collectorNumber: true,
          card: { select: { canonicalName: true } },
          prices: { where: { kind: "trend", source: { code: "cardmarket" } }, select: { id: true } },
          snapshots: { where: { kind: "trend", source: { code: "cardmarket" } }, select: { id: true } },
        },
      });
      for (const row of rows) {
        if (matchedIds.has(row.id)) continue;
        assert.equal(
          row.prices.length,
          0,
          `DB price leak on unmatched ${setCode} ${row.collectorNumber} ${row.card.canonicalName}`,
        );
        assert.equal(
          row.snapshots.length,
          0,
          `DB snapshot leak on unmatched ${setCode} ${row.collectorNumber} ${row.card.canonicalName}`,
        );
      }
    }
  });
});
