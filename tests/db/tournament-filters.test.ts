/**
 * Filtres de l'annuaire des tournois mémorisés sur le compte : PUT /api/tournaments/filters et lecture
 * par la page /tournois. Comptes de test en @example.com, supprimés à la fin même en cas d'échec.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { PUT as saveRoute } from "../../src/app/api/tournaments/filters/route";
import { SESSION_COOKIE, createSession, registerAccount } from "../../src/lib/auth";
import { prisma } from "../../src/lib/prisma";
import { savedDirectoryFiltersOf } from "../../src/lib/tournament/saved-filters";
import { cleanupCreatedRateLimits } from "../helpers/rate-limit";

const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const createdUserIds: string[] = [];
let first: { id: string; token: string };
let second: { id: string; token: string };

cleanupCreatedRateLimits();

async function save(body: unknown, session: string | null) {
  const headers = new Headers({ "content-type": "application/json" });
  if (session) headers.set("cookie", `${SESSION_COOKIE}=${encodeURIComponent(session)}`);
  const response = await saveRoute(new Request("http://127.0.0.1/api/tournaments/filters", { method: "PUT", headers, body: JSON.stringify(body) }));
  return response.status;
}

async function account(label: string) {
  const user = await registerAccount({
    email: `filters.${label}.${stamp}@example.com`,
    password: "motdepasse-robuste",
    displayName: `Filtres ${label}`,
  });
  createdUserIds.push(user.id);
  return { id: user.id, token: (await createSession(user.id)).token };
}

beforeAll(async () => {
  first = await account("first");
  second = await account("second");
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
});

describe("filtres de tournois mémorisés", () => {
  it("refuse sans session", async () => {
    assert.equal(await save({ filters: { country: "FR" } }, null), 401);
  });

  it("enregistre les filtres de la page (clés inconnues écartées) et les rend au même compte seulement", async () => {
    const filters = { country: "FR", period: "month", lat: "48.85", lng: "2.35", radius: "50", place: "Paris", view: "map" };
    assert.equal(await save({ filters: { ...filters, inconnu: "x" } }, first.token), 200);
    assert.deepEqual(await savedDirectoryFiltersOf(first.token), filters);
    assert.equal(await savedDirectoryFiltersOf(second.token), null);
    assert.equal(await savedDirectoryFiltersOf(undefined), null);
  });

  it("ne garde jamais la position de l'appareil (« Autour de moi », sans nom de ville)", async () => {
    assert.equal(await save({ filters: { lat: "43.58", lng: "7.12", radius: "25", sort: "distance", price: "free" } }, first.token), 200);
    assert.deepEqual(await savedDirectoryFiltersOf(first.token), { sort: "distance", price: "free" });
  });

  it("remplace les filtres au changement suivant et les efface à la réinitialisation", async () => {
    assert.equal(await save({ filters: { price: "free" } }, first.token), 200);
    assert.deepEqual(await savedDirectoryFiltersOf(first.token), { price: "free" });
    assert.equal(await save({ filters: {} }, first.token), 200);
    assert.equal(await savedDirectoryFiltersOf(first.token), null);
  });

  it("refuse un corps invalide", async () => {
    assert.equal(await save({ filters: { country: 12 } }, first.token), 400);
    assert.equal(await save({}, first.token), 400);
  });
});
