/**
 * Import des decks méta en base et route du cron (cf. specs/decks/meta). Site simulé à partir des extraits
 * de tests/fixtures/meta-decks (aucun réseau). Travaille sur une COPIE de la base, supprimée à la fin.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";
import { LJD_DECKS, ljdDeckPage, ljdDeckPath, ljdHomePage } from "../helpers/ljd-pages";

type Prisma = typeof import("../../src/lib/prisma").prisma;
type ImportModule = typeof import("../../src/lib/meta-decks/import");

let db: Awaited<ReturnType<typeof openDatabaseCopy>> | null = null;
let prisma: Prisma;
let lib: ImportModule;
let GET: typeof import("../../src/app/api/cron/import-meta-decks/route").GET;
const savedSecret = process.env.CRON_SECRET;
const SECRET = `meta-secret-${Date.now().toString(36)}`;

const SITE = "https://cyberpunk-tcg-sim.online";
const fixture = (slug: string) => readFileSync(path.join(process.cwd(), "tests", "fixtures", "meta-decks", `${slug}.html`), "utf8");
const WEEKLY = fixture("weekly-meta-2026-w48");
const TOURNAMENT = fixture("collector-s-campus-online-friendly-brawl");
const SEASON = fixture("season-1");

/** Site simulé : slug → page HTML (ou statut d'erreur). */
function site(pages: Record<string, string | number>) {
  const fetch = (async (input: string | URL | Request) => {
    const { pathname } = new URL(String(input));
    if (pathname === "/robots.txt") return new Response("User-agent: *\nAllow: /\nDisallow: /api/\n");
    if (pathname === "/meta/sitemap.xml") {
      const urls = Object.keys(pages).map((slug) => `<url><loc>${SITE}/meta/${slug}</loc></url>`);
      return new Response(`<urlset>${urls.join("")}</urlset>`);
    }
    const page = pages[pathname.replace(/^\/meta\//, "")];
    if (page === undefined) return new Response("", { status: 404 });
    return typeof page === "number" ? new Response("", { status: page }) : new Response(page);
  }) as typeof globalThis.fetch;
  return { fetch, userAgent: "test", sleep: async () => undefined };
}

const counts = async () => ({
  events: await prisma.metaEvent.count(),
  decks: await prisma.metaDeck.count(),
  appearances: await prisma.metaDeckAppearance.count(),
});

beforeAll(async () => {
  db = await openDatabaseCopy("meta-decks-");
  prisma = db.prisma;
  lib = await import("../../src/lib/meta-decks/import");
  ({ GET } = await import("../../src/app/api/cron/import-meta-decks/route"));
  process.env.CRON_SECRET = SECRET;
}, 120_000);

afterAll(async () => {
  process.env.CRON_SECRET = savedSecret;
  await db?.cleanup();
});

beforeEach(async () => {
  await prisma.metaEvent.deleteMany();
  await prisma.metaDeck.deleteMany();
});

describe("import des decks méta", () => {
  it("importe hebdo, tournoi et saison, sans carte inconnue", async () => {
    const result = await lib.importMetaDecks(prisma, site({ "weekly-meta-2026-w48": WEEKLY, "collector-s-campus-online-friendly-brawl": TOURNAMENT, "season-1": SEASON }));
    assert.deepEqual(result, { status: "imported", events: 3, decks: 28, unreadable: [] });
    const { appearances, events } = await counts();
    assert.equal(events, 3);
    assert.equal(appearances, 28);
    assert.equal(await prisma.metaDeckCard.count({ where: { cardId: null } }), 0);
    const weekly = await prisma.metaEvent.findUniqueOrThrow({ where: { slug: "weekly-meta-2026-w48" }, select: { kind: true, name: true, date: true, sourceUrl: true } });
    assert.deepEqual(weekly, { kind: "weekly", name: "Week 48", date: new Date("2026-11-28T00:00:00.000Z"), sourceUrl: `${SITE}/meta/weekly-meta-2026-w48` });
  });

  it("même liste dans deux rapports : un seul deck joué 2 fois ; réimport idempotent", async () => {
    const pages = { "weekly-meta-2026-w48": WEEKLY, "weekly-meta-2026-w47": WEEKLY.replace("Week 48", "Week 47") };
    await lib.importMetaDecks(prisma, site(pages));
    const first = await counts();
    assert.deepEqual(first, { events: 2, decks: 10, appearances: 20 });
    assert.equal(await prisma.metaDeck.count({ where: { appearanceCount: 2 } }), 10);

    await lib.importMetaDecks(prisma, site(pages));
    assert.deepEqual(await counts(), first);
  });

  it("carte inconnue du catalogue : deck importé, carte gardée par son nom", async () => {
    const changed = WEEKLY.replace("cb-floor-it:2", "cb-carte-inexistante:2");
    await lib.importMetaDecks(prisma, site({ "weekly-meta-2026-w48": changed }));
    const unknown = await prisma.metaDeckCard.findMany({ where: { cardId: null }, select: { unknownName: true, quantity: true } });
    assert.deepEqual(unknown, [{ unknownName: "carte inexistante", quantity: 2 }]);
  });

  it("réimport d'un rapport récent dont une liste change : ancien deck supprimé, compteurs recalculés", async () => {
    const now = new Date("2026-12-03T05:30:00.000Z");
    await lib.importMetaDecks(prisma, site({ "weekly-meta-2026-w48": WEEKLY, "weekly-meta-2026-w47": WEEKLY }), now);
    const before = await prisma.metaDeck.findMany({ select: { fingerprint: true } });

    // Semaine 48 corrigée par le site : la liste du 1er change (relue, car datée de moins de 14 jours).
    const changed = WEEKLY.replace("cb-floor-it:2", "cb-floor-it:3");
    await lib.importMetaDecks(prisma, site({ "weekly-meta-2026-w48": changed, "weekly-meta-2026-w47": WEEKLY }), now);
    const after = await prisma.metaDeck.findMany({ select: { fingerprint: true, appearanceCount: true } });
    assert.equal(after.length, 11);
    assert.equal(after.filter((deck) => !before.some((old) => old.fingerprint === deck.fingerprint)).length, 1);
    assert.equal(after.filter((deck) => deck.appearanceCount === 1).length, 2);
    assert.equal(await prisma.metaDeckAppearance.count(), 20);

    // La semaine 47 disparaît du site (404) : signalée, le reste importé.
    const gone = await lib.importMetaDecks(prisma, site({ "weekly-meta-2026-w48": changed, "weekly-meta-2026-w47": 404 }), now);
    assert.equal(gone.status === "imported" && gone.unreadable.length, 1);
  });

  it("refus du site : échec, rien n'est écrit", async () => {
    const result = await lib.importMetaDecks(prisma, site({ "weekly-meta-2026-w48": WEEKLY, "season-1": 403 }));
    assert.equal(result.status, "failed");
    assert.deepEqual(await counts(), { events: 0, decks: 0, appearances: 0 });
  });

  it("page sans deck : signalée illisible, les autres sont importées", async () => {
    const result = await lib.importMetaDecks(prisma, site({ "weekly-meta-2026-w48": WEEKLY, "season-1": "<html></html>" }));
    assert.equal(result.status === "imported" && result.events, 1);
    assert.equal(result.status === "imported" && result.unreadable.length, 1);
  });
});

/** Site LJD simulé : page du jeu et pages de liste (chemin → HTML ou statut d'erreur). */
function ljdSite(home: string, lists: Record<string, string | number>) {
  const fetch = (async (input: string | URL | Request) => {
    const { origin, pathname } = new URL(String(input));
    assert.equal(origin, "https://www.lesjoueursdudimanche.fr");
    if (pathname === "/robots.txt") return new Response("User-Agent: *\nAllow: /\nDisallow: /api/\n");
    if (pathname === "/cardgame/cyberpunk") return new Response(home);
    const page = lists[pathname];
    if (page === undefined) return new Response("", { status: 404 });
    return typeof page === "number" ? new Response("", { status: page }) : new Response(page);
  }) as typeof globalThis.fetch;
  return { fetch, userAgent: "test", sleep: async () => undefined };
}

describe("import de la Méta classée LJD", () => {
  const lists = Object.fromEntries(LJD_DECKS.map((deck) => [ljdDeckPath(deck.slug), ljdDeckPage(deck)]));

  it("un rapport « ljd » tenu à jour : trios classés, cartes reconnues, réimport sans doublon", async () => {
    const result = await lib.importLjdMetaDecks(prisma, ljdSite(ljdHomePage(LJD_DECKS), lists));
    assert.deepEqual(result, { status: "imported", events: 1, decks: LJD_DECKS.length, unreadable: [] });
    const event = await prisma.metaEvent.findUniqueOrThrow({ where: { slug: lib.LJD_EVENT_SLUG }, select: { kind: true, date: true, sourceUrl: true } });
    assert.deepEqual(event, { kind: "ljd", date: new Date("2026-11-16T00:00:00.000Z"), sourceUrl: "https://www.lesjoueursdudimanche.fr/cardgame/cyberpunk" });
    assert.equal(await prisma.metaDeckCard.count({ where: { cardId: null } }), 0);

    // Nouveau relevé : même rapport mis à jour (date), pas un deuxième classement des mêmes decks.
    await lib.importLjdMetaDecks(prisma, ljdSite(ljdHomePage(LJD_DECKS, "2026-11-17"), lists));
    assert.deepEqual(await counts(), { events: 1, decks: LJD_DECKS.length, appearances: LJD_DECKS.length });
    assert.equal(await prisma.metaDeck.count({ where: { appearanceCount: 1, lastPlacedAt: new Date("2026-11-17T00:00:00.000Z") } }), LJD_DECKS.length);

    const { listMetaDecks } = await import("../../src/lib/meta-decks/read");
    const { decks } = await listMetaDecks(prisma, "best", 10, "en");
    assert.deepEqual(decks[0].appearances.map((appearance) => [appearance.kind, appearance.placement]), [["ljd", 1]]);
    assert.deepEqual(decks[0].appearances[0].stats, { tier: "S", winRate: 56.8, games: 3034 });
    // Sideboard de la page LJD (7 cartes), hors des 43 du deck principal.
    assert.equal(decks[0].cards.reduce((sum, card) => sum + card.quantity, 0), 43);
    assert.equal(decks[0].sideboard.reduce((sum, card) => sum + card.quantity, 0), 7);
  });

  it("liste retirée : signalée, les autres importées ; refus du site : échec sans écriture", async () => {
    const [first, second] = LJD_DECKS;
    const gone = await lib.importLjdMetaDecks(prisma, ljdSite(ljdHomePage(LJD_DECKS), { [ljdDeckPath(first.slug)]: lists[ljdDeckPath(first.slug)] }));
    assert.equal(gone.status === "imported" && gone.decks, 1);
    assert.equal(gone.status === "imported" && gone.unreadable.length, 1);

    await prisma.metaEvent.deleteMany();
    await prisma.metaDeck.deleteMany();
    const refused = await lib.importLjdMetaDecks(prisma, ljdSite(ljdHomePage(LJD_DECKS), { ...lists, [ljdDeckPath(second.slug)]: 403 }));
    assert.equal(refused.status, "failed");
    assert.deepEqual(await counts(), { events: 0, decks: 0, appearances: 0 });
  });
});

describe("lecture pour l'onglet Méta", () => {
  it("tri récent / plus joués, pagination, Legends et classements", async () => {
    const { listMetaDecks } = await import("../../src/lib/meta-decks/read");
    // Tournoi du 23 nov. ; la liste hebdo du 28 nov. est aussi celle de la semaine 47 (jouée 2 fois).
    await lib.importMetaDecks(prisma, site({ "weekly-meta-2026-w48": WEEKLY, "weekly-meta-2026-w47": WEEKLY, "collector-s-campus-online-friendly-brawl": TOURNAMENT }));

    const played = await listMetaDecks(prisma, "played", 5, "en");
    assert.equal(played.decks.length, 5);
    assert.equal(played.hasMore, true);
    assert.ok(played.decks.every((deck) => deck.appearanceCount === 2));

    const recent = await listMetaDecks(prisma, "recent", 100, "en");
    assert.equal(recent.hasMore, false);
    assert.equal(recent.decks.at(-1)?.appearances[0].kind, "tournament");
    assert.equal(recent.decks.at(-1)?.appearances[0].stats, null);
    const top = recent.decks[0];
    assert.equal(top.legends.length, 3);
    assert.equal(top.appearances.length, 2);
    assert.equal(top.appearances[0].sourceUrl.startsWith(`${SITE}/meta/weekly-meta-2026-w4`), true);
    assert.equal(top.cards.reduce((sum, card) => sum + card.quantity, 0), 43);
    // Sideboard du lien « Open in deck builder », à part du deck principal.
    assert.equal(top.sideboard.reduce((sum, card) => sum + card.quantity, 0), 7);
    assert.deepEqual(top.unknownCards, []);

    // Meilleure place moyenne : ordre croissant, moyennes cohérentes avec les classements affichés.
    const best = await listMetaDecks(prisma, "best", 100, "en");
    assert.equal(best.decks.length, recent.decks.length);
    const averages = best.decks.map((deck) => deck.averagePlacement ?? Infinity);
    assert.deepEqual(averages, [...averages].sort((a, b) => a - b));
    for (const deck of best.decks) {
      const placements = deck.appearances.map((appearance) => appearance.placement);
      assert.equal(deck.averagePlacement, placements.reduce((sum, placement) => sum + placement, 0) / placements.length);
    }
    assert.equal(best.decks[0].averagePlacement, 1);
    const page = await listMetaDecks(prisma, "best", 3, "en");
    assert.deepEqual(
      page.decks.map((deck) => deck.id),
      best.decks.slice(0, 3).map((deck) => deck.id),
    );
    assert.equal(page.hasMore, true);

    // Page d'un deck : mêmes données que la liste, plus le visuel de chaque carte.
    const { getMetaDeck } = await import("../../src/lib/meta-decks/read");
    const detail = await getMetaDeck(prisma, top.id, "en");
    assert.ok(detail);
    assert.deepEqual(detail.cards, top.cards);
    assert.equal(detail.lines.reduce((sum, line) => sum + line.quantity, 0), 43);
    assert.equal(detail.sideboardLines.reduce((sum, line) => sum + line.quantity, 0), 7);
    assert.ok(detail.lines.every((line) => line.imagePath));
    assert.equal(await getMetaDeck(prisma, "deck-inexistant", "en"), null);
  });

  it("filtres : couleurs des Legends et Legend précise, pour chaque tri", async () => {
    const { listMetaDecks, metaDeckFilters } = await import("../../src/lib/meta-decks/read");
    const { colorKey } = await import("../../src/lib/meta-decks/filters");
    await lib.importMetaDecks(prisma, site({ "weekly-meta-2026-w48": WEEKLY, "collector-s-campus-online-friendly-brawl": TOURNAMENT }));
    const all = (await listMetaDecks(prisma, "recent", 100, "en")).decks;

    const none = await metaDeckFilters(prisma, { colors: null, legend: null });
    assert.equal(none.ids, null);
    assert.equal(none.facets.colors.reduce((sum, entry) => sum + entry.count, 0), all.length);

    const { key } = none.facets.colors[0];
    const byColors = await metaDeckFilters(prisma, { colors: key, legend: null });
    const expected = all.filter((deck) => colorKey(deck.legends) === key).map((deck) => deck.id);
    assert.ok(expected.length > 0);
    for (const sort of ["recent", "played", "best"] as const) {
      const listed = await listMetaDecks(prisma, sort, 100, "en", byColors.ids ?? undefined);
      assert.deepEqual(listed.decks.map((deck) => deck.id).sort(), [...expected].sort());
    }

    const { name } = none.facets.legends[0];
    const byLegend = await metaDeckFilters(prisma, { colors: null, legend: name });
    const withLegend = (await listMetaDecks(prisma, "best", 100, "en", byLegend.ids ?? undefined)).decks;
    assert.equal(withLegend.length, none.facets.legends[0].count);
    assert.ok(withLegend.every((deck) => deck.legends.some((legend) => legend.name === name)));

    const nothing = await metaDeckFilters(prisma, { colors: "zzz", legend: null });
    assert.deepEqual((await listMetaDecks(prisma, "recent", 100, "en", nothing.ids ?? undefined)).decks, []);
  });
});

describe("route du cron", () => {
  it("refuse sans le secret", async () => {
    const response = await GET(new Request("http://localhost/api/cron/import-meta-decks", { headers: { authorization: "Bearer faux" } }));
    assert.equal(response.status, 401);
  });
});
