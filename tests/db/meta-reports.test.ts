/**
 * Rapports méta (cf. openspec/changes/meta-reports/specs/decks/meta-reports) : index, page d'un rapport,
 * précédent et suivant du même type, LJD sans page. Travaille sur une COPIE de la base SQLite ; tout ce
 * qui est créé est supprimé dans afterAll.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const DAY = 24 * 60 * 60_000;
const BASE = Date.UTC(2026, 0, 5);

let db: Awaited<ReturnType<typeof openDatabaseCopy>> | null = null;
let prisma: Prisma;
let reports: typeof import("../../src/lib/meta-decks/reports");
const eventIds: string[] = [];
const deckIds: string[] = [];
let legends: { id: string; name: string }[];
let other: { id: string; slug: string };

async function event(slug: string, kind: string, days: number, placements: string[][]) {
  const created = await prisma.metaEvent.create({
    data: { slug: `${slug}-${stamp}`, kind, name: `Rapport ${slug}`, date: new Date(BASE + days * DAY), sourceUrl: `https://example.com/${slug}`, importedAt: new Date(BASE + days * DAY) },
  });
  eventIds.push(created.id);
  for (const [index, names] of placements.entries()) {
    const deck = await prisma.metaDeck.create({
      data: {
        fingerprint: `${stamp}-${slug}-${index}`,
        lastPlacedAt: created.date,
        appearanceCount: 1,
        cards: {
          create: [
            ...legends.filter((legend) => names.includes(legend.name)).map((legend) => ({ cardId: legend.id, quantity: 1 })),
            { cardId: other.id, quantity: 3 },
            { cardId: other.id, quantity: 2, sideboard: true },
            { unknownName: "Carte inconnue", quantity: 1 },
          ],
        },
        appearances: { create: { eventId: created.id, placement: index + 1 } },
      },
    });
    deckIds.push(deck.id);
  }
  return created.slug;
}

beforeAll(async () => {
  db = await openDatabaseCopy("meta-reports-");
  prisma = db.prisma;
  reports = await import("../../src/lib/meta-decks/reports");
  // Copie jetable : les rapports déjà importés sont retirés pour que « premier rapport d'un type » soit vrai.
  await prisma.metaEvent.deleteMany({});
  const found = await prisma.card.findMany({ where: { cardType: "Legend", isActive: true }, select: { id: true, name: true }, distinct: ["name"], take: 4, orderBy: { name: "asc" } });
  assert.equal(found.length, 4, "il faut 4 Legends dans le catalogue");
  legends = found;
  const card = await prisma.card.findFirst({ where: { cardType: "Unit", isActive: true }, select: { id: true, slug: true } });
  assert.ok(card);
  other = card;
});

afterAll(async () => {
  try {
    if (prisma) {
      await prisma.metaEvent.deleteMany({ where: { id: { in: eventIds } } });
      await prisma.metaDeck.deleteMany({ where: { id: { in: deckIds } } });
    }
  } finally {
    await db?.cleanup();
  }
});

describe("rapports méta", () => {
  let w1: string;
  let w2: string;
  let w3: string;
  let tournament: string;
  let ljd: string;

  beforeAll(async () => {
    const [a, b, c, d] = legends.map((legend) => legend.name) as [string, string, string, string];
    w1 = await event("w1", "weekly", 0, [[a, b, c]]);
    tournament = await event("t1", "tournament", 3, [[b, c, d]]);
    w2 = await event("w2", "weekly", 7, [[b, c, d], [a, b, c]]);
    ljd = await event("ljd", "ljd", 8, [[a, b, c]]);
    w3 = await event("w3", "weekly", 14, [[a, b, c]]);
  });

  it("l'index liste les rapports du plus récent au plus ancien, sans LJD", async () => {
    const list = await reports.listMetaReports(prisma, "en");
    const ours = list.filter((report) => report.slug.endsWith(stamp)).map((report) => report.slug);
    assert.deepEqual(ours, [w3, w2, tournament, w1]);
    assert.ok(!list.some((report) => report.slug === ljd));
    const second = list.find((report) => report.slug === w2);
    assert.deepEqual(second?.winner.map((legend) => legend.name), legends.slice(1, 4).map((legend) => legend.name));
  });

  it("un rapport : classement, précédent et suivant du même type, archétypes du précédent", async () => {
    const report = await reports.getMetaReport(prisma, w2, "en");
    assert.ok(report);
    assert.deepEqual(report.rows.map((row) => row.placement), [1, 2]);
    assert.equal(report.rows[0]?.legends.length, 3);
    assert.equal(report.previous?.slug, w1);
    assert.equal(report.next?.slug, w3);
    assert.equal(report.previousArchetypes?.length, 1);
    const lines = report.rows[0]?.lines ?? [];
    assert.ok(lines.some((line) => line.card === null), "carte inconnue gardée comme ligne sans carte");
    assert.ok(lines.some((line) => line.sideboard));
    assert.equal(lines.filter((line) => line.legend).length, 3);
  });

  it("premier rapport d'un type : ni précédent ni archétypes précédents", async () => {
    const report = await reports.getMetaReport(prisma, tournament, "en");
    assert.equal(report?.previous, null);
    assert.equal(report?.previousArchetypes, null);
  });

  it("fiche d'une carte : decks classés qui la jouent, les plus récents, sideboard non compté", async () => {
    const { cardMetaDecks } = await import("../../src/lib/meta-decks/card-decks");
    const placed = await prisma.metaDeck.count({ where: { appearances: { some: {} } } });
    const meta = await cardMetaDecks(prisma, other.id);
    assert.deepEqual([meta.count, meta.total, meta.decks.length], [6, placed, 3]);
    assert.deepEqual(meta.decks[0], {
      id: deckIds.at(-1),
      quantity: 3,
      legends: legends.slice(0, 3).map((legend) => legend.name),
      event: "Rapport w3",
      placement: 1,
    });
  });

  it("slug inconnu ou rapport LJD : null", async () => {
    assert.equal(await reports.getMetaReport(prisma, `inconnu-${stamp}`, "en"), null);
    assert.equal(await reports.getMetaReport(prisma, ljd, "en"), null);
  });

  it("dernier import des rapports qui ont une page : LJD ignoré", async () => {
    assert.equal((await reports.latestReportImport(prisma))?.valueOf(), BASE + 14 * DAY);
  });
});
