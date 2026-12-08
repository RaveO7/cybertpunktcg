/**
 * Tournois officiels dans l'annuaire public (cf. specs/tournaments/discovery) : fusion avec les
 * tournois du site, filtres, « Voir plus » (pages), carte en lieux, facettes, date de mise à jour.
 * Travaille sur une COPIE de la base : tables officielles vidées puis remplies par le test.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";
import { directoryFacetsSchema, directoryMapSchema, officialStoreEventsSchema, publicDirectorySchema } from "../../src/lib/api-responses";

type Prisma = typeof import("../../src/lib/prisma").prisma;

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const now = Date.now();

let db: Awaited<ReturnType<typeof openDatabaseCopy>> | null = null;
let prisma: Prisma;
let listRoute: typeof import("../../src/app/api/tournaments/public/route");
let facetsRoute: typeof import("../../src/app/api/tournaments/public/facets/route");
let storeRoute: typeof import("../../src/app/api/tournaments/public/official-stores/[id]/route");

const LYON = { lat: 45.764, lng: 4.8357 };

async function get(query: string) {
  const response = await listRoute.GET(new Request(`http://127.0.0.1/api/tournaments/public?${query}`));
  assert.equal(response.status, 200);
  return response.json() as Promise<unknown>;
}

async function list(query: string) {
  const body = publicDirectorySchema.parse(await get(query));
  return { ...body, officialIds: body.entries.flatMap((entry) => (entry.source === "official" ? [entry.id] : [])) };
}

async function event(id: string, storeId: string, data: { startsAt: Date; entryFee?: number | null; status?: string; name?: string; format?: string }) {
  await prisma.officialEvent.create({
    data: {
      id,
      storeId,
      name: data.name ?? `Tournoi ${id}`,
      startsAt: data.startsAt,
      timeZone: "Europe/Paris",
      format: data.format ?? "constructed",
      entryFee: data.entryFee === undefined ? 5 : data.entryFee,
      currency: "EUR",
      playerCap: 16,
      status: data.status ?? "open",
      registrationUrl: `https://melee.gg/Tournament/View/${id}`,
    },
  });
}

beforeAll(async () => {
  db = await openDatabaseCopy("cptcg-official-directory-");
  prisma = db.prisma;
  listRoute = await import("../../src/app/api/tournaments/public/route");
  facetsRoute = await import("../../src/app/api/tournaments/public/facets/route");
  storeRoute = await import("../../src/app/api/tournaments/public/official-stores/[id]/route");
  // Copie seulement : tables officielles et statut de l'import repartis de zéro.
  await prisma.officialStore.deleteMany({});
  await prisma.jobStatus.deleteMany({ where: { name: "import-official-events" } });
  await prisma.officialStore.createMany({
    data: [
      { id: "lyon", name: "Boutique Lyon", address: "1 rue de Lyon", country: "FR", ...LYON, website: "https://www.instagram.com/lyon", placeId: "ChIJ_lyon_place" },
      { id: "paris", name: "Boutique Paris", address: "1 rue de Paris", country: "FR", lat: 48.8566, lng: 2.3522 },
      { id: "brux", name: "Boutique Bruxelles", address: "1 rue Neuve", country: "BE", lat: 50.8503, lng: 4.3517 },
      { id: "berlin", name: "Laden Berlin", address: "1 Alexanderplatz", country: "DE", lat: 52.52, lng: 13.405 },
    ],
  });
  await event("lyon-free", "lyon", { startsAt: new Date(now + DAY), entryFee: 0 });
  await event("lyon-unknown", "lyon", { startsAt: new Date(now + 2 * DAY), entryFee: null });
  // En cours depuis 2 h : encore listé, mais plus « inscriptions ouvertes ».
  await event("lyon-started", "lyon", { startsAt: new Date(now - 2 * HOUR), status: "started" });
  await event("lyon-paid", "lyon", { startsAt: new Date(now + 3 * DAY), entryFee: 10 });
  // Commencé il y a 4 h 05 : n'est plus listé.
  await event("lyon-old", "lyon", { startsAt: new Date(now - 4 * HOUR - 5 * 60_000) });
  await event("paris-1", "paris", { startsAt: new Date(now + DAY) });
  // 60 tournois à Bruxelles : deux blocs de « Voir plus ».
  // Types d'événement et de jeu, à Berlin (pays à part pour ne pas changer les autres comptes).
  await event("berlin-brawl", "berlin", { startsAt: new Date(now + DAY), name: "NIGHT CITY BRAWL 06-12" });
  await event("berlin-brawl-2", "berlin", { startsAt: new Date(now + 2 * DAY), name: "Kelpie City Brawl", format: "freeform" });
  await event("berlin-showdown", "berlin", { startsAt: new Date(now + 3 * DAY), name: "Night City Showdown" });
  await event("berlin-pre", "berlin", { startsAt: new Date(now + 4 * DAY), name: "Pre-Release Edgerunners", format: "sealed" });
  for (let i = 0; i < 60; i++) await event(`brux-${String(i).padStart(2, "0")}`, "brux", { startsAt: new Date(now + (i + 1) * HOUR) });
});

afterAll(async () => {
  await db?.cleanup();
});

describe("tournois officiels dans l'annuaire", () => {
  it("rayon autour de Lyon : officiels avec distance, commencés depuis plus de 4 h exclus", async () => {
    const res = await list(`lat=${LYON.lat}&lng=${LYON.lng}&radius=25&sort=distance&source=official`);
    assert.deepEqual(res.officialIds.sort(), ["lyon-free", "lyon-paid", "lyon-started", "lyon-unknown"]);
    const free = res.entries.find((entry) => entry.id === "lyon-free");
    assert.equal(free?.source === "official" && free.distanceKm, 0);
    assert.equal(free?.source === "official" && free.registrationUrl, "https://melee.gg/Tournament/View/lyon-free");
  });

  it("filtre de source : site seulement → aucun officiel ; officiels seulement → aucun tournoi du site", async () => {
    assert.deepEqual((await list("source=site&country=FR")).officialIds, []);
    const officials = await list("source=official&country=FR");
    assert.ok(officials.entries.every((entry) => entry.source === "official"));
    assert.equal(officials.total, 5);
  });

  it("filtres non vérifiables : officiels masqués ; pays conservé", async () => {
    for (const query of ["match=bo3", "format=boutique", "city=lyon&country=FR", "region=Rhône&country=FR", "seats=1", "shop=x"]) {
      assert.deepEqual((await list(query)).officialIds, [], query);
    }
    assert.ok((await list("country=BE")).officialIds.length > 0);
  });

  it("prix : inconnu exclu des deux filtres ; inscriptions ouvertes excluent les tournois en cours", async () => {
    const near = `lat=${LYON.lat}&lng=${LYON.lng}&radius=10&source=official`;
    assert.deepEqual((await list(`${near}&price=free`)).officialIds, ["lyon-free"]);
    assert.deepEqual((await list(`${near}&price=paid`)).officialIds, ["lyon-started", "lyon-paid"]);
    assert.ok(!(await list(`${near}&open=1`)).officialIds.includes("lyon-started"));
  });

  it("« Voir plus » : 50 puis 10, triés par date, total exact", async () => {
    const first = await list("country=BE&source=official");
    assert.equal(first.total, 60);
    assert.equal(first.entries.length, 50);
    assert.equal(first.officialIds[0], "brux-00");
    const second = await list("country=BE&source=official&page=2");
    assert.equal(second.entries.length, 10);
    assert.equal(second.officialIds[9], "brux-59");
    assert.equal(new Set([...first.officialIds, ...second.officialIds]).size, 60);
  });

  it("fusion site + officiels triée par date, découpée sans trou ni doublon entre les pages", async () => {
    const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    // Tournois du site intercalés entre les officiels de Bruxelles (1 h, 2 h… ; site à 0,5 h, 10,5 h…).
    const siteIds: string[] = [];
    for (let i = 0; i < 6; i++) {
      const row = await prisma.tournament.create({
        data: {
          code: `OFF${stamp}${i}`.toUpperCase(),
          name: `Site ${stamp} ${i}`,
          visibility: "public",
          startsAt: new Date(now + (i * 10 + 0.5) * HOUR),
          city: "Bruxelles",
          cityKey: "bruxelles",
          country: "BE",
          lat: 50.85,
          lng: 4.35,
        },
        select: { id: true },
      });
      siteIds.push(row.id);
    }
    try {
      const pages = [await list("country=BE"), await list("country=BE&page=2")];
      const ours = (res: Awaited<ReturnType<typeof list>>) =>
        res.entries.filter((entry) => entry.source === "official" || siteIds.includes(entry.id));
      const merged = pages.flatMap(ours);
      assert.equal(merged.filter((entry) => entry.source === "official").length, 60);
      assert.deepEqual(merged.filter((entry) => entry.source === "site").map((entry) => entry.id), siteIds);
      const dates = pages.flatMap((res) => res.entries).map((entry) => entry.startsAt ?? "");
      assert.deepEqual(dates, [...dates].sort(), "ordre par date conservé d'une page à l'autre");
      assert.equal(new Set(pages.flatMap((res) => res.entries.map((entry) => `${entry.source}:${entry.id}`))).size, pages[0].entries.length + pages[1].entries.length);
    } finally {
      await prisma.tournament.deleteMany({ where: { id: { in: siteIds } } });
    }
  });

  it("type d'événement d'après le nom (toutes casses) et type de jeu", async () => {
    assert.deepEqual((await list("country=DE&kind=brawl")).officialIds, ["berlin-brawl", "berlin-brawl-2"]);
    assert.deepEqual((await list("country=DE&kind=showdown")).officialIds, ["berlin-showdown"]);
    assert.deepEqual((await list("country=DE&kind=prerelease")).officialIds, ["berlin-pre"]);
    assert.deepEqual((await list("country=DE&game=sealed")).officialIds, ["berlin-pre"]);
    assert.deepEqual((await list("country=DE&game=freeform&kind=brawl")).officialIds, ["berlin-brawl-2"]);
  });

  it("type d'événement filtre aussi les tournois du site par leur nom ; type de jeu les masque", async () => {
    const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const ids: string[] = [];
    for (const [i, name] of ["Brawl du jeudi", "Tournoi amical"].entries()) {
      const row = await prisma.tournament.create({
        data: { code: `KND${stamp}${i}`.toUpperCase(), name, visibility: "public", startsAt: new Date(now + DAY), city: "Berlin", cityKey: "berlin", country: "DE", lat: 52.5, lng: 13.4 },
        select: { id: true },
      });
      ids.push(row.id);
    }
    try {
      const site = (res: Awaited<ReturnType<typeof list>>) => res.entries.filter((entry) => ids.includes(entry.id)).map((entry) => entry.id);
      assert.deepEqual(site(await list("country=DE&kind=brawl")), [ids[0]]);
      assert.deepEqual(site(await list("country=DE")), ids);
      assert.deepEqual(site(await list("country=DE&game=constructed")), []);
    } finally {
      await prisma.tournament.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it("carte : un lieu par boutique, 3 prochains tournois et le total", async () => {
    const body = directoryMapSchema.parse(await get("view=map&source=official"));
    const lyon = body.places.find((place) => place.lat === LYON.lat && place.lng === LYON.lng);
    assert.equal(lyon?.total, 4);
    assert.deepEqual(lyon?.items.map((item) => item.source === "official" && item.url), [
      "https://melee.gg/Tournament/View/lyon-started",
      "https://melee.gg/Tournament/View/lyon-free",
      "https://melee.gg/Tournament/View/lyon-unknown",
    ]);
    assert.equal(body.places.find((place) => place.lat === 50.8503)?.total, 60);
  });

  it("facettes : pays des boutiques officielles ; date de mise à jour après un import réussi", async () => {
    const facets = directoryFacetsSchema.parse(await (await facetsRoute.GET(new Request("http://127.0.0.1/api/tournaments/public/facets"))).json());
    assert.ok(facets.countries.includes("BE") && facets.countries.includes("FR"));
    assert.equal((await list("source=official")).officialUpdatedAt, null);
    const at = new Date("2026-11-28T04:00:00.000Z");
    await prisma.jobStatus.create({ data: { name: "import-official-events", lastRunAt: at, lastSuccessAt: at } });
    assert.equal((await list("source=official")).officialUpdatedAt, at.toISOString());
  });

  it("lien et identifiant Google de la boutique dans l'annuaire", async () => {
    const res = await list(`lat=${LYON.lat}&lng=${LYON.lng}&radius=25&source=official`);
    const entry = res.entries.find((item) => item.id === "lyon-free");
    assert.equal(entry?.source === "official" && entry.storeWebsite, "https://www.instagram.com/lyon");
    assert.equal(entry?.source === "official" && entry.placeId, "ChIJ_lyon_place");
    assert.equal(entry?.source === "official" && entry.storeId, "lyon");
  });

  it("prochains tournois d'une boutique : listés, triés par date, anciens exclus", async () => {
    const call = (id: string) => storeRoute.GET(new Request(`http://127.0.0.1/api/tournaments/public/official-stores/${id}`), { params: Promise.resolve({ id }) });
    const body = officialStoreEventsSchema.parse(await (await call("lyon")).json());
    assert.deepEqual(body.events.map((item) => item.id), ["lyon-started", "lyon-free", "lyon-unknown", "lyon-paid"]);
    assert.deepEqual(officialStoreEventsSchema.parse(await (await call("inconnue")).json()).events, []);
    assert.equal((await call("x".repeat(65))).status, 404);
  });
});
