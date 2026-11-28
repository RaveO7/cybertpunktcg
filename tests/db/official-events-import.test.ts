/**
 * Import des tournois officiels en base et route du cron (cf. specs/tournaments/official-import).
 * Source simulée (aucun réseau). Travaille sur une COPIE de la base, supprimée à la fin.
 */
import assert from "node:assert/strict";
import { afterAll, afterEach, beforeAll, describe, it, vi } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;
type ImportModule = typeof import("../../src/lib/official-events/import");

let db: Awaited<ReturnType<typeof openDatabaseCopy>> | null = null;
let prisma: Prisma;
let lib: ImportModule;
let GET: typeof import("../../src/app/api/cron/import-official-events/route").GET;
const savedSecret = process.env.CRON_SECRET;
const SECRET = `official-secret-${Date.now().toString(36)}`;

type FakeStore = { id: string; country?: string };
type FakeEvent = { id: string; statusName?: string; entryFee?: number | null };

/** Source simulée : boutiques, tournois par boutique, boutiques dont la lecture échoue. */
function source(stores: FakeStore[], events: Record<string, FakeEvent[]>, failing: string[] = []) {
  const fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    const match = /stores\/([^/]+)\/events$/.exec(url);
    if (!match) {
      return Response.json({
        stores: stores.map((store, index) => ({
          id: store.id,
          storeName: `Boutique ${store.id}`,
          addressFormatted: `${index} rue du Test`,
          lat: 45 + index / 100,
          lng: 4.8,
          country: store.country ?? "FR",
        })),
      });
    }
    const id = decodeURIComponent(match[1]);
    if (failing.includes(id)) return new Response("", { status: 503 });
    return Response.json({
      source: "melee",
      organizationLinked: true,
      events: (events[id] ?? []).map((event) => ({
        id: event.id,
        name: `Tournoi ${event.id}`,
        startsAt: "2030-01-15T18:00:00.000Z",
        timeZone: "Europe/Paris",
        format: "Constructed",
        entryFee: event.entryFee === undefined ? 5 : event.entryFee,
        playerCap: 16,
        statusName: event.statusName ?? "NotStarted",
        registrationUrl: `https://melee.gg/Tournament/View/${event.id}`,
      })),
    });
  }) as typeof globalThis.fetch;
  return { fetch, userAgent: "test" };
}

const eventIds = async () => (await prisma.officialEvent.findMany({ select: { id: true }, orderBy: { id: "asc" } })).map((row) => row.id);

beforeAll(async () => {
  db = await openDatabaseCopy("cptcg-official-");
  prisma = db.prisma;
  lib = await import("../../src/lib/official-events/import");
  ({ GET } = await import("../../src/app/api/cron/import-official-events/route"));
  // Copie seulement : on repart de tables vides.
  await prisma.officialStore.deleteMany({});
  await prisma.jobStatus.deleteMany({ where: { name: "import-official-events" } });
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  if (savedSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = savedSecret;
  await db?.cleanup();
});

describe("import des tournois officiels", () => {
  it("import initial : boutiques et tournois publiés seulement, doublons fusionnés", async () => {
    const result = await lib.importOfficialEvents(
      prisma,
      source([{ id: "a" }, { id: "b" }, { id: "c", country: "US" }], {
        a: [{ id: "e1" }, { id: "e2", statusName: "Canceled" }, { id: "e3", statusName: "Hidden" }],
        b: [{ id: "e1" }, { id: "e4", statusName: "Started", entryFee: null }],
        c: [{ id: "e5" }],
      }),
      2,
    );
    assert.deepEqual(result, { status: "imported", stores: 3, events: 3, failedStores: 0 });
    assert.deepEqual(await eventIds(), ["e1", "e4", "e5"]);
    const e4 = await prisma.officialEvent.findUnique({ where: { id: "e4" } });
    assert.equal(e4?.status, "started");
    assert.equal(e4?.entryFee, null);
    assert.equal((await prisma.officialEvent.findUnique({ where: { id: "e5" } }))?.currency, "USD");
  });

  it("tournoi retiré supprimé ; boutique en échec : ses tournois de la veille conservés", async () => {
    const result = await lib.importOfficialEvents(
      prisma,
      source([{ id: "a" }, { id: "b" }, { id: "c" }], { a: [{ id: "e1" }, { id: "e6" }], b: [], c: [] }, ["c"]),
      2,
    );
    assert.deepEqual(result, { status: "imported", stores: 3, events: 2, failedStores: 1 });
    // e4 (boutique b, retiré) supprimé ; e5 (boutique c, en échec) conservé.
    assert.deepEqual(await eventIds(), ["e1", "e5", "e6"]);
    assert.equal((await prisma.officialStore.findUnique({ where: { id: "c" } }))?.country, "FR", "boutique mise à jour");
  });

  it("boutique disparue : supprimée avec ses tournois", async () => {
    await lib.importOfficialEvents(prisma, source([{ id: "a" }, { id: "b" }], { a: [{ id: "e1" }], b: [] }), 2);
    assert.deepEqual((await prisma.officialStore.findMany({ select: { id: true }, orderBy: { id: "asc" } })).map((row) => row.id), ["a", "b"]);
    assert.deepEqual(await eventIds(), ["e1"]);
  });

  it("liste tronquée ou majorité des boutiques illisibles : rien n'est modifié", async () => {
    assert.equal((await lib.importOfficialEvents(prisma, source([], {}), 2)).status, "failed");
    const many = Array.from({ length: 6 }, (_, index) => ({ id: `m${index}` }));
    await lib.importOfficialEvents(prisma, source(many, {}), 2);
    assert.equal(await prisma.officialStore.count(), 6);
    const truncated = await lib.importOfficialEvents(prisma, source([{ id: "m0" }, { id: "m1" }], {}), 2);
    assert.equal(truncated.status, "failed");
    const unreadable = await lib.importOfficialEvents(prisma, source(many, { m0: [{ id: "x" }] }, ["m1", "m2", "m3", "m4"]), 2);
    assert.equal(unreadable.status, "failed");
    assert.equal(await prisma.officialStore.count(), 6);
    assert.equal(await prisma.officialEvent.count({ where: { id: "x" } }), 0);
  });
});

describe("cron import-official-events", () => {
  const call = (authorization?: string) =>
    GET(new Request("http://127.0.0.1/api/cron/import-official-events", { headers: authorization ? { authorization } : {} }));

  it("refuse un appel sans le secret, sans rien lancer", async () => {
    process.env.CRON_SECRET = SECRET;
    const spy = vi.spyOn(globalThis, "fetch");
    assert.equal((await call()).status, 401);
    assert.equal((await call("Bearer faux")).status, 401);
    assert.equal(spy.mock.calls.length, 0);
  });

  it("source en panne : 502, échec enregistré, données conservées", async () => {
    process.env.CRON_SECRET = SECRET;
    const before = await prisma.officialStore.count();
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("", { status: 503 }));
    const response = await call(`Bearer ${SECRET}`);
    assert.equal(response.status, 502);
    const job = await prisma.jobStatus.findUnique({ where: { name: "import-official-events" } });
    assert.equal(job?.consecutiveFailures, 1);
    assert.match(job?.lastError ?? "", /HTTP 503/);
    assert.equal(await prisma.officialStore.count(), before);
  });

  it("succès : statut du job remis à zéro", async () => {
    process.env.CRON_SECRET = SECRET;
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const fake = source([{ id: "m0" }, { id: "m1" }, { id: "m2" }, { id: "m3" }], {});
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => fake.fetch(input));
    const response = await call(`Bearer ${SECRET}`);
    assert.equal(response.status, 200);
    const job = await prisma.jobStatus.findUnique({ where: { name: "import-official-events" } });
    assert.equal(job?.consecutiveFailures, 0);
    assert.ok(job?.lastSuccessAt);
  });
});
