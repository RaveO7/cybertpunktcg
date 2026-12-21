/**
 * Suivi d'audience maison : empreinte du jour (même visiteur, même jour → même empreinte ; lendemain → autre),
 * clics sortants qui partagent l'empreinte des pages vues, purge des pages vues, clics sortants, événements et
 * clics de plus de 13 mois et des sels passés. Travaille sur une COPIE de la base SQLite :
 * la purge supprime toutes les lignes anciennes, pas seulement celles du test.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;
type PageViews = typeof import("../../src/lib/audience/page-views");
type OutboundClicks = typeof import("../../src/lib/audience/outbound-clicks");

let prisma: Prisma;
let pageViews: PageViews;
let outboundClicks: OutboundClicks;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  ({ prisma, cleanup } = await openDatabaseCopy("audience-"));
  pageViews = await import("../../src/lib/audience/page-views");
  outboundClicks = await import("../../src/lib/audience/outbound-clicks");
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

describe("recordOutboundClick", () => {
  it("garde l'emplacement et la carte, avec l'empreinte du jour des pages vues", async () => {
    await prisma.pageView.deleteMany();
    await prisma.outboundClick.deleteMany();
    const at = new Date("2026-06-01T08:00:00Z");
    const { path: _path, referrer: _referrer, signedIn: _signedIn, ...visitor } = view;
    await pageViews.recordPageView(view, at);
    await outboundClicks.recordOutboundClick({ ...visitor, placement: "card", card: "johnny-silverhand" }, at);
    await outboundClicks.recordOutboundClick({ ...visitor, placement: "deck", card: null }, new Date("2026-06-01T09:00:00Z"));

    const [pageView] = await prisma.pageView.findMany();
    const clicks = await prisma.outboundClick.findMany({ orderBy: { createdAt: "asc" } });
    assert.deepEqual(
      clicks.map((click) => [click.day, click.placement, click.card, click.locale, click.device, click.country]),
      [
        ["2026-06-01", "card", "johnny-silverhand", "fr", "desktop", "FR"],
        ["2026-06-01", "deck", null, "fr", "desktop", "FR"],
      ],
    );
    assert.ok(clicks.every((click) => click.visitorHash === pageView.visitorHash));
    const raw = JSON.stringify(clicks);
    assert.ok(!raw.includes("203.0.113") && !raw.includes("Mozilla"));
  });
});

describe("purgeAudience", () => {
  it("supprime pages vues, clics sortants, événements et clics de plus de 13 mois et les sels des jours passés", async () => {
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
    await prisma.outboundClick.deleteMany();
    const outbound = { placement: "card", card: "johnny-silverhand", locale: "fr", device: "desktop", country: null };
    await prisma.outboundClick.createMany({
      data: [{ ...outbound, day: "old", visitorHash: "a", createdAt: old }, { ...outbound, day: "recent", visitorHash: "b", createdAt: recent }],
    });
    const event = { name: "search", value: "johnny", device: "mobile", signedIn: false };
    await prisma.usageEvent.createMany({ data: [{ ...event, day: "old", createdAt: old }, { ...event, day: "recent", createdAt: recent }] });
    const click = { path: "/cartes", device: "mobile", viewport: 390, x: 500, y: 200, target: "button", rage: false, dead: false };
    await prisma.clickSample.createMany({ data: [{ ...click, day: "old", createdAt: old }, { ...click, day: "recent", createdAt: recent }] });

    assert.deepEqual(await pageViews.purgeAudience(now), { views: 1, outbound: 1, events: 1, clicks: 1, salts: 1 });
    assert.deepEqual(await prisma.pageView.findMany({ select: { day: true } }), [{ day: "recent" }]);
    assert.deepEqual(await prisma.outboundClick.findMany({ select: { day: true } }), [{ day: "recent" }]);
    assert.deepEqual(await prisma.usageEvent.findMany({ select: { day: true } }), [{ day: "recent" }]);
    assert.deepEqual(await prisma.clickSample.findMany({ select: { day: true } }), [{ day: "recent" }]);
    assert.deepEqual(await prisma.statsSalt.findMany({ select: { day: true } }), [{ day: "2026-06-02" }]);
  });
});
