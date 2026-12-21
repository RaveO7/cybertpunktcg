/**
 * Événements d'usage (POST /api/stats/event, ajouts et import enregistrés par leurs routes) et lots de clics
 * (POST /api/stats/clicks) : contenu anonyme, refus des noms inconnus et des lots invalides, exclusions.
 * Les comptes, événements, clics et compteurs RateLimit créés par le fichier sont supprimés à la fin.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { POST as postCollection } from "../../src/app/api/collection/route";
import { POST as postImport } from "../../src/app/api/collection/import/route";
import { POST as postClicks } from "../../src/app/api/stats/clicks/route";
import { POST as postEvent } from "../../src/app/api/stats/event/route";
import { POST as postWishlist } from "../../src/app/api/wishlist/route";
import * as auth from "../../src/lib/auth";
import { prisma } from "../../src/lib/prisma";
import { cleanupCreatedRateLimits } from "../helpers/rate-limit";

cleanupCreatedRateLimits();

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const BROWSER = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const since = new Date();
const userIds: string[] = [];
let printingId = "";

const previousTrustProxy = process.env.TRUST_PROXY;
beforeAll(async () => {
  printingId = (await prisma.printing.findFirstOrThrow({ where: { isActive: true }, select: { id: true } })).id;
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.usageEvent.deleteMany({ where: { OR: [{ value: { contains: stamp } }, { createdAt: { gte: since }, value: printingId }] } });
  await prisma.usageEvent.deleteMany({ where: { createdAt: { gte: since }, name: "import", value: "collection" } });
  await prisma.clickSample.deleteMany({ where: { createdAt: { gte: since }, path: { contains: stamp } } });
  if (previousTrustProxy === undefined) delete process.env.TRUST_PROXY;
  else process.env.TRUST_PROXY = previousTrustProxy;
});
beforeEach(() => {
  process.env.TRUST_PROXY = "1";
});

function request(url: string, body: unknown, { ip = "198.51.100.30", userAgent = BROWSER, cookie }: { ip?: string; userAgent?: string; cookie?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-real-ip": ip, "user-agent": userAgent };
  if (cookie) headers.cookie = cookie;
  return new Request(`http://localhost:3000${url}`, { method: "POST", headers, body: JSON.stringify(body) });
}

async function member(label: string, role?: string) {
  const user = await auth.registerAccount({ email: `usage.${label}.${stamp}@example.com`, password: "motdepasse-robuste", displayName: null });
  userIds.push(user.id);
  if (role) await prisma.user.update({ where: { id: user.id }, data: { role } });
  return `${auth.SESSION_COOKIE}=${encodeURIComponent((await auth.createSession(user.id)).token)}`;
}

describe("POST /api/stats/event", () => {
  it("enregistre une recherche sans donnée personnelle", async () => {
    const response = await postEvent(request("/api/stats/event", { name: "search", value: `jonny ${stamp}`, count: 0, locale: "en" }));
    assert.equal(response.status, 204);
    const row = await prisma.usageEvent.findFirstOrThrow({ where: { value: `jonny ${stamp}` } });
    assert.equal(row.name, "search");
    assert.equal(row.count, 0);
    assert.equal(row.locale, "en");
    assert.equal(row.device, "mobile");
    assert.equal(row.signedIn, false);
    assert.ok(!JSON.stringify(row).includes("198.51.100"));
  });

  it("refuse un nom inconnu, un ajout envoyé par le navigateur et une valeur vide", async () => {
    assert.equal((await postEvent(request("/api/stats/event", { name: "purchase", value: stamp, locale: "fr" }))).status, 400);
    assert.equal((await postEvent(request("/api/stats/event", { name: "collection-add", value: stamp, locale: "fr" }))).status, 400);
    assert.equal((await postEvent(request("/api/stats/event", { name: "search", value: " ", locale: "fr" }))).status, 400);
    assert.equal(await prisma.usageEvent.count({ where: { value: stamp } }), 0);
  });

  it("ignore robots, administrateurs et suivi coupé", async () => {
    const value = `ignore ${stamp}`;
    await postEvent(request("/api/stats/event", { name: "filter", value, locale: "fr" }, { userAgent: "Googlebot/2.1" }));
    await postEvent(request("/api/stats/event", { name: "filter", value, locale: "fr" }, { cookie: await member("admin", "admin") }));
    process.env.AUDIENCE_TRACKING = "off";
    try {
      assert.equal((await postEvent(request("/api/stats/event", { name: "filter", value, locale: "fr" }))).status, 204);
    } finally {
      delete process.env.AUDIENCE_TRACKING;
    }
    assert.equal(await prisma.usageEvent.count({ where: { value } }), 0);
  });
});

describe("événements enregistrés par les routes", () => {
  it("ajout à la collection, aux souhaits et import, sans identifiant de compte", async () => {
    const cookie = await member("membre");
    const added = await postCollection(request("/api/collection", { printingId, quantity: 2 }, { cookie }));
    assert.equal(added.status, 200);
    const wished = await postWishlist(request("/api/wishlist", { printingId }, { cookie }));
    assert.equal(wished.status, 200);
    // Modifier un souhait existant n'est pas un ajout.
    await postWishlist(request("/api/wishlist", { printingId, notes: "x" }, { cookie }));
    const imported = await postImport(request("/api/collection/import", { lines: [{ printingId, conditionCode: "NM", quantity: 1 }] }, { cookie }));
    assert.equal(imported.status, 200);

    const rows = await prisma.usageEvent.findMany({
      where: { createdAt: { gte: since }, OR: [{ value: printingId }, { name: "import", value: "collection" }] },
      orderBy: { createdAt: "asc" },
    });
    assert.deepEqual(
      rows.map((row) => [row.name, row.count, row.signedIn]),
      [
        ["collection-add", 2, true],
        ["wishlist-add", null, true],
        ["import", 1, true],
      ],
    );
    assert.ok(!JSON.stringify(rows).includes(userIds.at(-1) ?? "-"));
  });
});

describe("POST /api/stats/clicks", () => {
  const click = { x: 500, y: 320, target: "button", rage: false, dead: false };

  it("enregistre le lot sur la page ramenée à sa route", async () => {
    const response = await postClicks(request("/api/stats/clicks", { path: `/cartes/${stamp}?q=x`, viewport: 390, clicks: [click, { ...click, rage: true }] }));
    assert.equal(response.status, 204);
    const rows = await prisma.clickSample.findMany({ where: { path: `/cartes/${stamp}` } });
    assert.equal(rows.length, 2);
    assert.equal(rows[0].device, "mobile");
    assert.equal(rows[0].viewport, 390);
  });

  it("masque un jeton de partage", async () => {
    await postClicks(request("/api/stats/clicks", { path: `/classeur/secret-${stamp}`, viewport: 1280, clicks: [click] }));
    assert.equal(await prisma.clickSample.count({ where: { path: { contains: `secret-${stamp}` } } }), 0);
    const masked = await prisma.clickSample.findMany({ where: { path: "/classeur/[token]", createdAt: { gte: since } }, select: { id: true } });
    assert.equal(masked.length, 1);
    await prisma.clickSample.deleteMany({ where: { id: { in: masked.map((row) => row.id) } } });
  });

  it("refuse un lot de plus de 50 clics, une position hors bornes ou un chemin hors du site", async () => {
    const path = `/cartes/refus-${stamp}`;
    assert.equal((await postClicks(request("/api/stats/clicks", { path, viewport: 390, clicks: Array(51).fill(click) }))).status, 400);
    assert.equal((await postClicks(request("/api/stats/clicks", { path, viewport: 390, clicks: [{ ...click, x: 1001 }] }))).status, 400);
    assert.equal((await postClicks(request("/api/stats/clicks", { path: `/inconnue/${stamp}/x`, viewport: 390, clicks: [click] }))).status, 400);
    assert.equal(await prisma.clickSample.count({ where: { path } }), 0);
  });

  it("ignore les pages d'administration et les robots", async () => {
    await postClicks(request("/api/stats/clicks", { path: "/admin/statistiques", viewport: 1280, clicks: [click] }));
    await postClicks(request("/api/stats/clicks", { path: `/cartes/bot-${stamp}`, viewport: 1280, clicks: [click] }, { userAgent: "HeadlessChrome" }));
    assert.equal(await prisma.clickSample.count({ where: { createdAt: { gte: since }, OR: [{ path: { startsWith: "/admin" } }, { path: `/cartes/bot-${stamp}` }] } }), 0);
  });
});
