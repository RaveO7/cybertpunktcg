/**
 * Blocs Usage et Parcours des statistiques d'administration, sur une COPIE de la base SQLite. La période se
 * termine en 2099 : seules les lignes datées par le test y tombent.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;
type Usage = typeof import("../../src/lib/admin-stats/usage");
type Journey = typeof import("../../src/lib/admin-stats/journey");
type PeriodModule = typeof import("../../src/lib/admin-stats/period");

let prisma: Prisma;
let usage: Usage;
let journey: Journey;
let periodEnding: PeriodModule["periodEnding"];
let cleanup: () => Promise<void>;

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2099-03-01T12:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);
const SESSION_DAYS = 400;

beforeAll(async () => {
  ({ prisma, cleanup } = await openDatabaseCopy("admin-stats-usage-"));
  usage = await import("../../src/lib/admin-stats/usage");
  journey = await import("../../src/lib/admin-stats/journey");
  ({ periodEnding } = await import("../../src/lib/admin-stats/period"));
});

afterAll(async () => {
  await cleanup();
});

describe("usageStats", () => {
  it("classe recherches, recherches sans résultat, filtres, cartes consultées et ajoutées, imports", async () => {
    const [first, second] = await prisma.printing.findMany({
      where: { isActive: true },
      select: { id: true, card: { select: { slug: true, displayName: true } } },
      distinct: ["cardId"],
      take: 2,
    });
    const event = { device: "mobile", signedIn: false, day: "2099-02-20", createdAt: daysAgo(9) };
    await prisma.usageEvent.createMany({
      data: [
        ...Array.from({ length: 3 }, () => ({ ...event, name: "search", value: "jonny", count: 0 })),
        { ...event, name: "search", value: "johnny", count: 4 },
        { ...event, name: "filter", value: "colors:red" },
        { ...event, name: "collection-add", value: first.id, count: 2 },
        { ...event, name: "collection-add", value: first.id, count: 1 },
        { ...event, name: "wishlist-add", value: second.id },
        { ...event, name: "import", value: "deck", count: 40 },
        // Période précédente : hors des classements.
        { ...event, name: "search", value: "ancien", count: 0, createdAt: daysAgo(40) },
      ],
    });
    const view = { locale: "fr", device: "mobile", signedIn: false, day: "2099-02-20", visitorHash: "x", createdAt: daysAgo(9) };
    await prisma.pageView.createMany({
      data: [
        { ...view, path: `/cartes/${first.card.slug}` },
        { ...view, path: `/cartes/${first.card.slug}` },
        { ...view, path: "/cartes" },
        // Page d'extension : pas une fiche de carte.
        ...Array.from({ length: 3 }, () => ({ ...view, path: "/cartes/extension/welcome-to-night-city" })),
      ],
    });

    const stats = await usage.usageStats(periodEnding(30, now));
    assert.deepEqual(stats.searches, [{ key: "jonny", count: 3 }, { key: "johnny", count: 1 }]);
    assert.deepEqual(stats.emptySearches, [{ key: "jonny", count: 3 }]);
    assert.deepEqual(stats.filters, [{ key: "colors:red", count: 1 }]);
    assert.deepEqual(stats.cardsViewed, [{ key: first.card.displayName, count: 2 }]);
    assert.deepEqual(stats.collectionAdds, [{ key: first.card.displayName, count: 2 }]);
    assert.deepEqual(stats.wishlistAdds, [{ key: second.card.displayName, count: 1 }]);
    assert.deepEqual(stats.deckImports, { current: 1, previous: 0 });
    assert.deepEqual(stats.collectionImports, { current: 0, previous: 0 });
  });
});

describe("journeyStats", () => {
  it("compte inscrits, première carte, premier deck et retours, sans les comptes trop récents ni les admins", async () => {
    const printing = await prisma.printing.findFirstOrThrow({ where: { isActive: true }, select: { id: true } });
    const condition = await prisma.condition.findFirstOrThrow({ select: { id: true } });
    const stamp = Date.now();
    const session = (userId: string, lastOpened: Date) =>
      prisma.session.create({ data: { userId, tokenHash: `journey-${userId}`, createdAt: lastOpened, expiresAt: new Date(lastOpened.getTime() + SESSION_DAYS * DAY) } });

    // Inscrit il y a 40 jours, revenu 35 jours plus tard, une carte et un deck.
    const loyal = await prisma.user.create({ data: { email: `journey-loyal-${stamp}@example.com`, createdAt: daysAgo(40) } });
    await session(loyal.id, daysAgo(5));
    await prisma.collectionItem.create({ data: { userId: loyal.id, printingId: printing.id, conditionId: condition.id, quantity: 1 } });
    await prisma.deck.create({ data: { userId: loyal.id, name: "Deck parcours" } });
    // Inscrit il y a 20 jours, revenu 10 jours plus tard : compte pour 7 jours, pas encore pour 30.
    const recent = await prisma.user.create({ data: { email: `journey-recent-${stamp}@example.com`, createdAt: daysAgo(20) } });
    await session(recent.id, daysAgo(10));
    // Inscrit il y a 3 jours : trop récent pour les retours.
    await prisma.user.create({ data: { email: `journey-new-${stamp}@example.com`, createdAt: daysAgo(3) } });
    // Administrateur : jamais compté.
    await prisma.user.create({ data: { email: `journey-admin-${stamp}@example.com`, role: "admin", createdAt: daysAgo(30) } });

    const stats = await journey.journeyStats(periodEnding(90, now), now);
    assert.equal(stats.signups, 3);
    assert.equal(stats.withCard, 1);
    assert.equal(stats.withDeck, 1);
    assert.deepEqual(stats.returned, [
      { days: 7, eligible: 2, returned: 2 },
      { days: 30, eligible: 1, returned: 1 },
    ]);
  });
});
