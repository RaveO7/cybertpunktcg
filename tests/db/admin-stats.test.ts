/**
 * Statistiques d'administration (src/lib/admin-stats) sur une COPIE de la base SQLite. La période se termine
 * en 2099 : seules les lignes datées par le test y tombent ; les totaux (tous temps) sont comparés avant/après.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;
type AdminStats = typeof import("../../src/lib/admin-stats");

let prisma: Prisma;
let stats: AdminStats;
let cleanup: () => Promise<void>;

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2099-01-10T12:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);
const SESSION_DAYS = 400;

beforeAll(async () => {
  ({ prisma, cleanup } = await openDatabaseCopy("admin-stats-"));
  stats = await import("../../src/lib/admin-stats");
});

afterAll(async () => {
  await cleanup();
});

const view = { path: "/cartes", locale: "fr", device: "mobile", signedIn: false, country: "FR", referrer: null };

describe("adminStatistics", () => {
  it("calcule chaque bloc sur la période et la précédente", async () => {
    const before = await stats.adminStatistics(7, now);

    // Audience : un visiteur sur deux jours (deux empreintes), un autre le même jour ; rien le 2099-01-07.
    await prisma.pageView.createMany({
      data: [
        { ...view, day: "2099-01-05", visitorHash: "a1", createdAt: new Date("2099-01-05T10:00:00Z") },
        { ...view, day: "2099-01-05", visitorHash: "a1", createdAt: new Date("2099-01-05T11:00:00Z"), path: "/decks" },
        { ...view, day: "2099-01-05", visitorHash: "b1", createdAt: new Date("2099-01-05T12:00:00Z"), referrer: "google.com" },
        { ...view, day: "2099-01-08", visitorHash: "a2", createdAt: new Date("2099-01-08T10:00:00Z"), locale: "en" },
        { ...view, day: "2099-01-01", visitorHash: "c0", createdAt: new Date("2099-01-01T10:00:00Z") },
      ],
    });

    // Comptes : un compte créé dans la période, actif il y a 3 jours ; un autre créé la période précédente.
    const active = await prisma.user.create({ data: { email: `stats-active-${Date.now()}@example.com`, createdAt: daysAgo(2) } });
    const older = await prisma.user.create({ data: { email: `stats-older-${Date.now()}@example.com`, createdAt: daysAgo(10) } });
    await prisma.session.create({
      data: { userId: active.id, tokenHash: `stats-${Date.now()}`, createdAt: daysAgo(3), expiresAt: new Date(daysAgo(3).getTime() + SESSION_DAYS * DAY) },
    });
    await prisma.deck.create({ data: { userId: active.id, name: "Deck stats", createdAt: daysAgo(1) } });
    await prisma.shop.create({
      data: {
        slug: `stats-shop-${Date.now()}`,
        ownerId: older.id,
        name: "Boutique stats",
        address: "1 rue du test",
        city: "Lyon",
        cityKey: "lyon",
        country: "FR",
        lat: 45.76,
        lng: 4.83,
      },
    });
    await prisma.clientError.create({ data: { message: "Error: stats", path: "/fr", serviceWorker: false, createdAt: daysAgo(1) } });
    await prisma.jobStatus.upsert({
      where: { name: "stats-job" },
      create: { name: "stats-job", lastRunAt: daysAgo(1), consecutiveFailures: 2 },
      update: { consecutiveFailures: 2 },
    });

    const result = await stats.adminStatistics(7, now);
    const { audience, accounts, activity, tournaments, health } = result;

    assert.deepEqual(audience.views, { current: 4, previous: 1 });
    assert.deepEqual(audience.visitors, { current: 3, previous: 1 });
    assert.equal(audience.daily.length, 8);
    assert.deepEqual(audience.daily.find((day) => day.day === "2099-01-05"), { day: "2099-01-05", views: 3, visitors: 2 });
    assert.deepEqual(audience.daily.find((day) => day.day === "2099-01-07"), { day: "2099-01-07", views: 0, visitors: 0 });
    assert.deepEqual(audience.paths[0], { key: "/cartes", count: 3 });
    assert.deepEqual(audience.referrers, [{ key: "google.com", count: 1 }]);
    assert.deepEqual(audience.locales, [{ key: "fr", count: 3 }, { key: "en", count: 1 }]);

    assert.equal(accounts.total, before.accounts.total + 2);
    assert.deepEqual(accounts.created, { current: 1, previous: 1 });
    assert.equal(accounts.active, before.accounts.active + 1);

    assert.deepEqual(activity.decks, { current: 1, previous: 0 });

    const pending = (rows: { key: string; count: number }[]) => rows.find((row) => row.key === "pending")?.count ?? 0;
    assert.equal(pending(tournaments.shops), pending(before.tournaments.shops) + 1);

    assert.deepEqual(health.clientErrors, { current: 1, previous: 0 });
    assert.deepEqual(health.topErrors, [{ key: "Error: stats", count: 1 }]);
    assert.equal(health.jobs.find((job) => job.name === "stats-job")?.consecutiveFailures, 2);

    assert.deepEqual(result.vercel, { status: "unconfigured" });

    // Connexions : une session ouverte dans la période, comptée au jour de son ouverture.
    assert.deepEqual(accounts.connections, { current: before.accounts.connections.current + 1, previous: before.accounts.connections.previous });
  });

  it("compte les clics CardNexus par jour, emplacement et carte, sans les filtres d'audience", async () => {
    const [johnny, other] = await prisma.card.findMany({ take: 2, orderBy: { slug: "asc" }, select: { slug: true, displayName: true } });
    const click = { locale: "fr", device: "desktop", country: "FR" };
    await prisma.outboundClick.createMany({
      data: [
        { ...click, placement: "card", card: johnny.slug, day: "2099-01-05", visitorHash: "v1", createdAt: new Date("2099-01-05T10:00:00Z") },
        { ...click, placement: "card", card: johnny.slug, day: "2099-01-05", visitorHash: "v1", createdAt: new Date("2099-01-05T10:05:00Z") },
        { ...click, placement: "printing", card: johnny.slug, day: "2099-01-08", visitorHash: "v2", createdAt: new Date("2099-01-08T10:00:00Z") },
        { ...click, placement: "wishlist", card: other.slug, day: "2099-01-08", visitorHash: "v3", createdAt: new Date("2099-01-08T11:00:00Z") },
        { ...click, placement: "deck", card: null, day: "2099-01-08", visitorHash: "v3", createdAt: new Date("2099-01-08T12:00:00Z") },
        { ...click, placement: "card", card: "carte-retiree", day: "2099-01-09", visitorHash: "v4", createdAt: new Date("2099-01-09T12:00:00Z") },
        // Période précédente.
        { ...click, placement: "deck", card: null, day: "2099-01-01", visitorHash: "v0", createdAt: new Date("2099-01-01T10:00:00Z") },
      ],
    });
    const { outboundClicks } = await stats.adminStatistics(7, now, { country: "BE" });
    assert.deepEqual(outboundClicks.clicks, { current: 6, previous: 1 });
    assert.deepEqual(outboundClicks.visitors, { current: 4, previous: 1 });
    assert.equal(outboundClicks.daily.length, 8);
    assert.deepEqual(
      outboundClicks.daily.filter((day) => day.clicks > 0),
      [
        { day: "2099-01-05", clicks: 2, visitors: 1 },
        { day: "2099-01-08", clicks: 3, visitors: 2 },
        { day: "2099-01-09", clicks: 1, visitors: 1 },
      ],
    );
    assert.equal(outboundClicks.daily.find((day) => day.day === "2099-01-07")?.clicks, 0);
    assert.deepEqual(outboundClicks.placements[0], { key: "card", count: 3 });
    assert.deepEqual(outboundClicks.placements.map((row) => row.key).sort(), ["card", "deck", "printing", "wishlist"]);
    assert.deepEqual(outboundClicks.cards[0], { slug: johnny.slug, name: johnny.displayName, count: 3 });
    assert.deepEqual(
      outboundClicks.cards.slice(1).sort((a, b) => a.slug.localeCompare(b.slug)),
      [
        { slug: "carte-retiree", name: "carte-retiree", count: 1 },
        { slug: other.slug, name: other.displayName, count: 1 },
      ].sort((a, b) => a.slug.localeCompare(b.slug)),
    );
  });

  it("filtre l'audience sur une valeur exacte, pour tous ses chiffres", async () => {
    const filtered = await stats.adminStatistics(7, now, { path: "/decks" });
    assert.deepEqual(filtered.audience.views, { current: 1, previous: 0 });
    assert.deepEqual(filtered.audience.visitors, { current: 1, previous: 0 });
    assert.deepEqual(filtered.audience.paths, [{ key: "/decks", count: 1 }]);
    assert.deepEqual(filtered.audience.daily.find((day) => day.day === "2099-01-05"), { day: "2099-01-05", views: 1, visitors: 1 });

    const bySource = await stats.adminStatistics(7, now, { referrer: "google.com", locale: "fr" });
    assert.equal(bySource.audience.views.current, 1);
    assert.deepEqual(bySource.audience.referrers, [{ key: "google.com", count: 1 }]);
    assert.equal((await stats.adminStatistics(7, now, { country: "DE" })).audience.views.current, 0);
  });

  it("ne compte pas les comptes administrateurs", async () => {
    const before = await stats.adminStatistics(7, now);
    const admin = await prisma.user.create({ data: { email: `stats-admin-${Date.now()}@example.com`, role: "admin", createdAt: daysAgo(1) } });
    await prisma.session.create({ data: { userId: admin.id, tokenHash: `stats-admin-${Date.now()}`, createdAt: daysAgo(1), expiresAt: new Date(daysAgo(1).getTime() + SESSION_DAYS * DAY) } });
    const after = await stats.adminStatistics(7, now);
    assert.equal(after.accounts.total, before.accounts.total);
    assert.deepEqual(after.accounts.created, before.accounts.created);
    assert.deepEqual(after.accounts.connections, before.accounts.connections);
    assert.equal(after.accounts.active, before.accounts.active);

    // Un membre connecté hier : compté dans les connexions et la courbe du jour.
    const member = await prisma.user.create({ data: { email: `stats-member-${Date.now()}@example.com`, createdAt: daysAgo(1) } });
    await prisma.session.create({ data: { userId: member.id, tokenHash: `stats-member-${Date.now()}`, createdAt: daysAgo(1), expiresAt: new Date(daysAgo(1).getTime() + SESSION_DAYS * DAY) } });
    const withMember = await stats.adminStatistics(7, now);
    assert.equal(withMember.accounts.connections.current, before.accounts.connections.current + 1);
    const yesterday = (rows: typeof withMember.accounts.daily) => rows.find((day) => day.day === "2099-01-09");
    assert.equal(yesterday(withMember.accounts.daily)?.connections, (yesterday(before.accounts.daily)?.connections ?? 0) + 1);
    assert.equal(yesterday(withMember.accounts.daily)?.created, (yesterday(before.accounts.daily)?.created ?? 0) + 1);
  });
});
