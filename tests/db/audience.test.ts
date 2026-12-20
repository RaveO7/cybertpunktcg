/**
 * Suivi d'audience maison : empreinte du jour (même visiteur, même jour → même empreinte ; lendemain → autre),
 * purge des pages vues de plus de 13 mois et des sels passés. Travaille sur une COPIE de la base SQLite :
 * la purge supprime toutes les lignes anciennes, pas seulement celles du test.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;
type PageViews = typeof import("../../src/lib/audience/page-views");

let prisma: Prisma;
let pageViews: PageViews;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  ({ prisma, cleanup } = await openDatabaseCopy("audience-"));
  pageViews = await import("../../src/lib/audience/page-views");
});

afterAll(async () => {
  await cleanup();
});

const view = {
  path: "/cartes",
  locale: "fr",
  referrer: null,
  device: "desktop" as const,
  country: "FR",
  signedIn: false,
  ip: "203.0.113.7",
  userAgent: "Mozilla/5.0 Test",
};

describe("recordPageView", () => {
  it("donne la même empreinte le même jour et une autre le lendemain", async () => {
    await prisma.pageView.deleteMany();
    await prisma.statsSalt.deleteMany();
    await pageViews.recordPageView(view, new Date("2026-06-01T08:00:00Z"));
    await pageViews.recordPageView({ ...view, path: "/decks" }, new Date("2026-06-01T20:00:00Z"));
    await pageViews.recordPageView(view, new Date("2026-06-02T08:00:00Z"));
    await pageViews.recordPageView({ ...view, ip: "203.0.113.8" }, new Date("2026-06-02T09:00:00Z"));

    const rows = await prisma.pageView.findMany({ orderBy: { createdAt: "asc" }, select: { day: true, path: true, visitorHash: true } });
    assert.deepEqual(rows.map((row) => [row.day, row.path]), [
      ["2026-06-01", "/cartes"],
      ["2026-06-01", "/decks"],
      ["2026-06-02", "/cartes"],
      ["2026-06-02", "/cartes"],
    ]);
    const [first, second, nextDay, otherVisitor] = rows.map((row) => row.visitorHash);
    assert.equal(first, second);
    assert.notEqual(first, nextDay);
    assert.notEqual(nextDay, otherVisitor);
    assert.match(first, /^[0-9a-f]{16}$/);
    // Aucune trace de l'IP ni du navigateur.
    const raw = JSON.stringify(await prisma.pageView.findMany());
    assert.ok(!raw.includes("203.0.113") && !raw.includes("Mozilla"));
  });
});

describe("purgeAudience", () => {
  it("supprime les pages vues, événements et clics de plus de 13 mois et les sels des jours passés", async () => {
    const now = new Date("2026-06-02T12:00:00Z");
    const day = 24 * 60 * 60 * 1000;
    const old = new Date(now.getTime() - 396 * day);
    const recent = new Date(now.getTime() - 394 * day);
    await prisma.pageView.deleteMany();
    await prisma.usageEvent.deleteMany();
    await prisma.clickSample.deleteMany();
    const { ip: _ip, userAgent: _userAgent, ...stored } = view;
    await prisma.pageView.createMany({
      data: [
        { ...stored, day: "old", visitorHash: "a", createdAt: old },
        { ...stored, day: "recent", visitorHash: "b", createdAt: recent },
      ],
    });
    const event = { name: "search", value: "johnny", device: "mobile", signedIn: false };
    await prisma.usageEvent.createMany({ data: [{ ...event, day: "old", createdAt: old }, { ...event, day: "recent", createdAt: recent }] });
    const click = { path: "/cartes", device: "mobile", viewport: 390, x: 500, y: 200, target: "button", rage: false, dead: false };
    await prisma.clickSample.createMany({ data: [{ ...click, day: "old", createdAt: old }, { ...click, day: "recent", createdAt: recent }] });

    assert.deepEqual(await pageViews.purgeAudience(now), { views: 1, events: 1, clicks: 1, salts: 1 });
    assert.deepEqual(await prisma.pageView.findMany({ select: { day: true } }), [{ day: "recent" }]);
    assert.deepEqual(await prisma.usageEvent.findMany({ select: { day: true } }), [{ day: "recent" }]);
    assert.deepEqual(await prisma.clickSample.findMany({ select: { day: true } }), [{ day: "recent" }]);
    assert.deepEqual(await prisma.statsSalt.findMany({ select: { day: true } }), [{ day: "2026-06-02" }]);
  });
});
