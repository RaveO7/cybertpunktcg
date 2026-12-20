/**
 * POST /api/stats/outbound : clic d'achat CardNexus enregistré sans donnée personnelle, robots et administrateurs
 * ignorés, clic invalide ou carte inconnue refusés, débit limité par IP. Les clics créés (repérés par leur empreinte :
 * navigateur propre au fichier), le sel du jour (s'il n'existait pas) et les compteurs RateLimit sont supprimés à la fin.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { POST } from "../../src/app/api/stats/outbound/route";
import { utcDay } from "../../src/lib/audience/classify";
import { dailySalt, visitorHash } from "../../src/lib/audience/page-views";
import { prisma } from "../../src/lib/prisma";
import { cleanupCreatedRateLimits } from "../helpers/rate-limit";

cleanupCreatedRateLimits();

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const BROWSER = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Test/${stamp}`;
const today = utcDay(new Date());
const usedIps = new Set<string>();
let saltExisted = false;
let slug = "";

const previousTrustProxy = process.env.TRUST_PROXY;
beforeAll(async () => {
  saltExisted = (await prisma.statsSalt.findUnique({ where: { day: today } })) !== null;
  slug = (await prisma.card.findFirstOrThrow({ select: { slug: true } })).slug;
});
afterAll(async () => {
  const salt = await dailySalt(today);
  const hashes = [...usedIps].map((ip) => visitorHash(salt, ip, BROWSER));
  await prisma.outboundClick.deleteMany({ where: { visitorHash: { in: hashes } } });
  if (!saltExisted) await prisma.statsSalt.deleteMany({ where: { day: today } });
  if (previousTrustProxy === undefined) delete process.env.TRUST_PROXY;
  else process.env.TRUST_PROXY = previousTrustProxy;
});

beforeEach(() => {
  process.env.TRUST_PROXY = "1";
});

function post(body: unknown, { ip = "198.51.100.30", userAgent = BROWSER, cookie }: { ip?: string; userAgent?: string; cookie?: string } = {}) {
  usedIps.add(ip);
  const headers: Record<string, string> = { "content-type": "text/plain", "x-real-ip": ip, "user-agent": userAgent, "x-vercel-ip-country": "be" };
  if (cookie) headers.cookie = cookie;
  return POST(new Request("http://localhost:3000/api/stats/outbound", { method: "POST", headers, body: JSON.stringify(body) }));
}

const clicksSince = (start: Date) => prisma.outboundClick.findMany({ where: { createdAt: { gte: start } }, orderBy: { createdAt: "asc" } });

describe("POST /api/stats/outbound", () => {
  it("enregistre le clic d'une carte et celui d'un deck sans donnée personnelle", async () => {
    const start = new Date();
    assert.equal((await post({ placement: "printing", card: slug, locale: "en" }, { cookie: "cptcg_session=abc" })).status, 204);
    assert.equal((await post({ placement: "deck", locale: "fr" })).status, 204);
    const rows = await clicksSince(start);
    assert.deepEqual(
      rows.map((row) => [row.placement, row.card, row.locale, row.device, row.country, row.day]),
      [
        ["printing", slug, "en", "mobile", "BE", today],
        ["deck", null, "fr", "mobile", "BE", today],
      ],
    );
    assert.equal(rows[0].visitorHash, rows[1].visitorHash);
    assert.ok(!JSON.stringify(rows).includes("198.51.100"));
  });

  it("ignore les robots et les clics d'un administrateur, mais compte ceux d'un membre", async () => {
    const auth = await import("../../src/lib/auth");
    const make = (label: string) =>
      auth.registerAccount({ email: `stats.outbound.${label}.${stamp}@example.com`, password: "motdepasse-robuste", displayName: null });
    const [admin, member] = await Promise.all([make("admin"), make("member")]);
    try {
      await prisma.user.update({ where: { id: admin.id }, data: { role: "admin" } });
      const cookie = async (userId: string) => `${auth.SESSION_COOKIE}=${encodeURIComponent((await auth.createSession(userId)).token)}`;
      const start = new Date();
      assert.equal((await post({ placement: "card", card: slug, locale: "fr" }, { userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)" })).status, 204);
      assert.equal((await post({ placement: "card", card: slug, locale: "fr" }, { cookie: await cookie(admin.id) })).status, 204);
      assert.equal((await clicksSince(start)).length, 0);
      assert.equal((await post({ placement: "wishlist", card: slug, locale: "fr" }, { cookie: await cookie(member.id) })).status, 204);
      assert.deepEqual((await clicksSince(start)).map((row) => row.placement), ["wishlist"]);
    } finally {
      await prisma.user.deleteMany({ where: { id: { in: [admin.id, member.id] } } });
    }
  });

  it("n'enregistre rien quand le suivi est coupé (serveur des tests e2e)", async () => {
    const start = new Date();
    process.env.AUDIENCE_TRACKING = "off";
    try {
      assert.equal((await post({ placement: "deck", locale: "fr" })).status, 204);
    } finally {
      delete process.env.AUDIENCE_TRACKING;
    }
    assert.equal((await clicksSince(start)).length, 0);
  });

  it("refuse une carte inconnue, un emplacement inconnu ou une carte sur le deck", async () => {
    const start = new Date();
    assert.equal((await post({ placement: "card", card: `inconnue-${stamp}`, locale: "fr" })).status, 400);
    assert.equal((await post({ placement: "ebay", card: slug, locale: "fr" })).status, 400);
    assert.equal((await post({ placement: "deck", card: slug, locale: "fr" })).status, 400);
    assert.equal((await post("pas du json")).status, 400);
    assert.equal((await clicksSince(start)).length, 0);
  });

  it("limite le débit par IP", async () => {
    const start = new Date();
    const ip = `198.51.100.${Math.floor(Math.random() * 100) + 100}`;
    let last = 204;
    for (let i = 0; i < 61; i += 1) last = (await post({ placement: "deck", locale: "fr" }, { ip })).status;
    assert.equal(last, 429);
    assert.equal((await clicksSince(start)).length, 60);
  });
});
