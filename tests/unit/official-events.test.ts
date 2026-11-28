/**
 * Import des tournois officiels : lecture de la source (réponses simulées, aucun réseau) et
 * règles pures (tournois retenus, devise, boutiques à créer / modifier / supprimer).
 * Cf. specs/tournaments/official-import.
 */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { currencyForCountry, isTruncated, planStoreChanges, toEventRow, type StoreRow } from "../../src/lib/official-events/mapping";
import { fetchSourceEvents, fetchSourceStores, type SourceEvent } from "../../src/lib/official-events/source";

const STORE: StoreRow = { id: "s1", name: "Playin Rivoli", address: "59 Rue de Rivoli, 75001 Paris, France", country: "FR", lat: 48.8592, lng: 2.3456 };

const EVENT: SourceEvent = {
  id: "e1",
  name: "Showdown Playin Rivoli",
  startsAt: "2026-12-20T10:30:00.000Z",
  timeZone: "Europe/Paris",
  format: "Constructed",
  entryFee: 10,
  playerCap: 24,
  statusName: "NotStarted",
  registrationUrl: "https://melee.gg/Tournament/View/509559",
};

function fakeFetch(body: unknown, status = 200) {
  const calls: string[] = [];
  const fetch = (async (url: string | URL | Request) => {
    calls.push(String(url));
    return new Response(JSON.stringify(body), { status });
  }) as typeof globalThis.fetch;
  return { calls, deps: { fetch, userAgent: "test" } };
}

describe("lecture de la source", () => {
  it("garde les boutiques valides et ignore les éléments illisibles", async () => {
    const valid = { id: "s1", storeName: "Playin", addressFormatted: "Paris", lat: 48.8, lng: 2.3, country: "FR", placeId: "x", socialWebsite: null, distanceMiles: 1 };
    const { deps, calls } = fakeFetch({ stores: [valid, { ...valid, id: "s2", lat: "nord" }, { ...valid, id: "s3", country: "France" }] });
    const result = await fetchSourceStores(deps);
    assert.deepEqual(result.status === "ok" && result.value.map((store) => store.id), ["s1"]);
    assert.match(calls[0], /lat=0&lng=0&radius=13000$/);
  });

  it("réponse en erreur ou de forme inattendue : échec typé, sans exception", async () => {
    assert.equal((await fetchSourceStores(fakeFetch({}, 503).deps)).status, "error");
    assert.equal((await fetchSourceStores(fakeFetch({ shops: [] }).deps)).status, "error");
    assert.equal((await fetchSourceEvents(fakeFetch({ source: "melee" }).deps, "s1")).status, "error");
    const network = { fetch: (async () => Promise.reject(new Error("ECONNRESET"))) as typeof fetch, userAgent: "test" };
    assert.deepEqual(await fetchSourceEvents(network, "s1"), { status: "error", reason: "ECONNRESET" });
  });

  it("événements : un champ manquant écarte seulement l'événement concerné", async () => {
    const { deps, calls } = fakeFetch({ source: "melee", organizationLinked: true, events: [EVENT, { ...EVENT, id: "e2", startsAt: null }] });
    const result = await fetchSourceEvents(deps, "s/1");
    assert.deepEqual(result.status === "ok" && result.value.map((event) => event.id), ["e1"]);
    assert.match(calls[0], /stores\/s%2F1\/events$/);
  });
});

describe("tournois retenus", () => {
  it("convertit un tournoi ouvert, avec devise du pays", () => {
    assert.deepEqual(toEventRow(EVENT, STORE), {
      id: "e1",
      storeId: "s1",
      name: "Showdown Playin Rivoli",
      startsAt: new Date("2026-12-20T10:30:00.000Z"),
      timeZone: "Europe/Paris",
      format: "constructed",
      entryFee: 10,
      currency: "EUR",
      playerCap: 24,
      status: "open",
      registrationUrl: "https://melee.gg/Tournament/View/509559",
    });
    assert.equal(toEventRow({ ...EVENT, statusName: "Started" }, STORE)?.status, "started");
  });

  it("ignore les tournois masqués, annulés ou sans lien Melee", () => {
    assert.equal(toEventRow({ ...EVENT, statusName: "Canceled" }, STORE), null);
    assert.equal(toEventRow({ ...EVENT, statusName: "Hidden" }, STORE), null);
    assert.equal(toEventRow({ ...EVENT, registrationUrl: "https://evil.example.com/melee.gg/" }, STORE), null);
  });

  it("prix inconnu : ni montant ni devise ; format ou fuseau inconnus neutralisés", () => {
    const row = toEventRow({ ...EVENT, entryFee: null, format: "Draft", timeZone: "Mars/Olympus" }, STORE);
    assert.equal(row?.entryFee, null);
    assert.equal(row?.currency, null);
    assert.equal(row?.format, null);
    assert.equal(row?.timeZone, "UTC");
  });

  it("devise par pays, null si inconnue", () => {
    assert.equal(currencyForCountry("DE"), "EUR");
    assert.equal(currencyForCountry("GB"), "GBP");
    assert.equal(currencyForCountry("US"), "USD");
    assert.equal(currencyForCountry("XX"), null);
  });
});

describe("rapprochement des boutiques", () => {
  it("liste tronquée : vide ou moins de la moitié des boutiques connues", () => {
    assert.equal(isTruncated(0, 0), true);
    assert.equal(isTruncated(0, 10), false);
    assert.equal(isTruncated(4800, 100), true);
    assert.equal(isTruncated(4800, 2400), false);
  });

  it("boutiques à créer, modifier et supprimer", () => {
    const gone = { ...STORE, id: "gone" };
    const moved = { ...STORE, id: "moved" };
    const plan = planStoreChanges([STORE, gone, moved], [STORE, { ...moved, address: "Nouvelle adresse" }, { ...STORE, id: "new" }]);
    assert.deepEqual(plan.create.map((row) => row.id), ["new"]);
    assert.deepEqual(plan.update.map((row) => [row.id, row.address]), [["moved", "Nouvelle adresse"]]);
    assert.deepEqual(plan.removeIds, ["gone"]);
  });
});
