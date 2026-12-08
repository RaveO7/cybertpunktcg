/**
 * POST /api/stats/view : page vue enregistrée sans donnée personnelle, paramètres retirés, robots et pages
 * d'administration ignorés, corps invalide refusé, débit limité par IP. Les pages vues, le sel du jour (s'il
 * n'existait pas) et les compteurs RateLimit créés par le fichier sont supprimés à la fin.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { POST } from "../../src/app/api/stats/view/route";
import { utcDay } from "../../src/lib/audience/classify";
import { prisma } from "../../src/lib/prisma";
import { cleanupCreatedRateLimits } from "../helpers/rate-limit";

cleanupCreatedRateLimits();

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const BROWSER = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const today = utcDay(new Date());
let saltExisted = false;

const previousTrustProxy = process.env.TRUST_PROXY;
beforeAll(async () => {
  saltExisted = (await prisma.statsSalt.findUnique({ where: { day: today } })) !== null;
});
afterAll(async () => {
  await prisma.pageView.deleteMany({ where: { path: { contains: stamp } } });
  if (!saltExisted) await prisma.statsSalt.deleteMany({ where: { day: today } });
  if (previousTrustProxy === undefined) delete process.env.TRUST_PROXY;
  else process.env.TRUST_PROXY = previousTrustProxy;
});

beforeEach(() => {
  process.env.TRUST_PROXY = "1";
});

function post(body: unknown, { ip = "198.51.100.20", userAgent = BROWSER, cookie }: { ip?: string; userAgent?: string; cookie?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "text/plain", "x-real-ip": ip, "user-agent": userAgent, "x-vercel-ip-country": "be" };
  if (cookie) headers.cookie = cookie;
  return POST(new Request("http://localhost:3000/api/stats/view", { method: "POST", headers, body: JSON.stringify(body) }));
}

describe("POST /api/stats/view", () => {
  it("enregistre la page vue sans paramètres ni donnée personnelle", async () => {
    const response = await post(
      { path: `/cartes/${stamp}?q=johnny`, locale: "en", referrer: "https://www.google.com/search?q=x" },
      { cookie: "cptcg_session=abc" },
    );
    assert.equal(response.status, 204);
    const rows = await prisma.pageView.findMany({ where: { path: { contains: stamp } } });
    assert.equal(rows.length, 1);
    const [row] = rows;
    assert.equal(row.path, `/cartes/${stamp}`);
    assert.equal(row.locale, "en");
    assert.equal(row.referrer, "google.com");
    assert.equal(row.device, "mobile");
    assert.equal(row.country, "BE");
    assert.equal(row.signedIn, true);
    assert.equal(row.day, today);
    assert.ok(!JSON.stringify(row).includes("198.51.100"));
  });

  it("ne garde jamais un jeton de partage : la route remplace sa valeur", async () => {
    const since = new Date();
    assert.equal((await post({ path: `/deck/secret-${stamp}`, locale: "fr" })).status, 204);
    const rows = await prisma.pageView.findMany({ where: { path: "/deck/[token]", createdAt: { gte: since } }, select: { id: true } });
    try {
      assert.equal(rows.length, 1);
      assert.equal(await prisma.pageView.count({ where: { path: { contains: `secret-${stamp}` } } }), 0);
    } finally {
      await prisma.pageView.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
    }
  });

  it("ignore une source interne au site", async () => {
    await post({ path: `/boutiques/${stamp}`, locale: "fr", referrer: "http://localhost:3000/fr" });
    const row = await prisma.pageView.findFirstOrThrow({ where: { path: `/boutiques/${stamp}` } });
    assert.equal(row.referrer, null);
    assert.equal(row.signedIn, false);
  });

  it("ignore les robots et les pages d'administration", async () => {
    const bot = await post({ path: `/cartes/bot-${stamp}`, locale: "fr" }, { userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)" });
    const admin = await post({ path: `/admin/statistiques?${stamp}`, locale: "fr" });
    assert.equal(bot.status, 204);
    assert.equal(admin.status, 204);
    assert.equal(await prisma.pageView.count({ where: { path: { contains: `/cartes/bot-${stamp}` } } }), 0);
    assert.equal(await prisma.pageView.count({ where: { path: { startsWith: "/admin" }, createdAt: { gte: new Date(Date.now() - 60_000) } } }), 0);
  });

  it("n'enregistre pas les visites d'un administrateur, mais celles d'un membre", async () => {
    const auth = await import("../../src/lib/auth");
    const make = (label: string) =>
      auth.registerAccount({ email: `stats.view.${label}.${stamp}@example.com`, password: "motdepasse-robuste", displayName: null });
    const [admin, member] = await Promise.all([make("admin"), make("member")]);
    try {
      await prisma.user.update({ where: { id: admin.id }, data: { role: "admin" } });
      const cookie = async (userId: string) => `${auth.SESSION_COOKIE}=${encodeURIComponent((await auth.createSession(userId)).token)}`;
      assert.equal((await post({ path: `/cartes/admin-${stamp}`, locale: "fr" }, { cookie: await cookie(admin.id) })).status, 204);
      assert.equal((await post({ path: `/cartes/membre-${stamp}`, locale: "fr" }, { cookie: await cookie(member.id) })).status, 204);
      assert.equal(await prisma.pageView.count({ where: { path: `/cartes/admin-${stamp}` } }), 0);
      assert.equal(await prisma.pageView.count({ where: { path: `/cartes/membre-${stamp}`, signedIn: true } }), 1);
    } finally {
      await prisma.user.deleteMany({ where: { id: { in: [admin.id, member.id] } } });
    }
  });

  it("n'enregistre rien quand le suivi est coupé (serveur des tests e2e)", async () => {
    process.env.AUDIENCE_TRACKING = "off";
    try {
      assert.equal((await post({ path: `/cartes/coupe-${stamp}`, locale: "fr" })).status, 204);
    } finally {
      delete process.env.AUDIENCE_TRACKING;
    }
    assert.equal(await prisma.pageView.count({ where: { path: `/cartes/coupe-${stamp}` } }), 0);
  });

  it("refuse un chemin hors du site ou une langue inconnue", async () => {
    assert.equal((await post({ path: `https://ailleurs.example/${stamp}`, locale: "fr" })).status, 400);
    assert.equal((await post({ path: `/${stamp}`, locale: "xx" })).status, 400);
    assert.equal((await post({ path: `/inconnue/${stamp}/x`, locale: "fr" })).status, 400);
    assert.equal((await post("pas du json")).status, 400);
  });

  it("limite le débit par IP", async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 100) + 100}`;
    let last = 204;
    for (let i = 0; i < 121; i += 1) last = (await post({ path: `/cartes/limite-${stamp}`, locale: "fr" }, { ip })).status;
    assert.equal(last, 429);
    assert.equal(await prisma.pageView.count({ where: { path: `/cartes/limite-${stamp}` } }), 120);
  });
});
