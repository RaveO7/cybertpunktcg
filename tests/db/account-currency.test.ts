// Monnaie d'affichage enregistrée sur le compte (PATCH /api/auth/account) et renvoyée par la session.
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it } from "vitest";
import { PATCH as patchAccount } from "../../src/app/api/auth/account/route";
import { GET as restoreSession } from "../../src/app/api/auth/session/route";
import { createSession, SESSION_COOKIE } from "../../src/lib/auth";
import { prisma } from "../../src/lib/prisma";
import { cleanupCreatedRateLimits } from "../helpers/rate-limit";

const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
let userId: string | null = null;
let otherId: string | null = null;
let token: string;

function request(method: string, body?: unknown, withSession = true) {
  const headers = new Headers({ "content-type": "application/json" });
  if (withSession) headers.set("cookie", `${SESSION_COOKIE}=${token}`);
  return new Request("http://127.0.0.1/api/auth/account", {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function sessionCurrency() {
  const response = await restoreSession(request("GET"));
  assert.equal(response.status, 200);
  return ((await response.json()) as { user: { currency: string | null } }).user.currency;
}

cleanupCreatedRateLimits();

beforeAll(async () => {
  userId = (await prisma.user.create({ data: { email: `monnaie.${stamp}@example.com`, passwordHash: "test-hash" } })).id;
  otherId = (await prisma.user.create({ data: { email: `monnaie.autre.${stamp}@example.com`, currency: "GBP" } })).id;
  token = (await createSession(userId)).token;
});

afterAll(async () => {
  const ids = [userId, otherId].filter((id): id is string => id != null);
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe("monnaie du compte", () => {
  it("vaut null (automatique) pour un nouveau compte", async () => {
    assert.equal(await sessionCurrency(), null);
  });

  it("enregistre le choix et le renvoie dans la session", async () => {
    const response = await patchAccount(request("PATCH", { currency: "USD" }));
    assert.equal(response.status, 200);
    assert.equal(((await response.json()) as { user: { currency: string } }).user.currency, "USD");
    assert.equal(await sessionCurrency(), "USD");
  });

  it("revient à automatique avec null, sans toucher aux autres comptes", async () => {
    const response = await patchAccount(request("PATCH", { currency: null }));
    assert.equal(response.status, 200);
    assert.equal(await sessionCurrency(), null);
    const other = await prisma.user.findUniqueOrThrow({ where: { id: otherId! }, select: { currency: true } });
    assert.equal(other.currency, "GBP");
  });

  it("refuse une monnaie inconnue et un appel sans session", async () => {
    assert.equal((await patchAccount(request("PATCH", { currency: "JPY" }))).status, 400);
    assert.equal((await patchAccount(request("PATCH", { currency: "EUR" }, false))).status, 401);
    assert.equal(await sessionCurrency(), null);
  });
});
