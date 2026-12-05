/**
 * GET /api/admin/statistics : 401 sans compte, 403 hors administrateurs, 400 pour une période inconnue,
 * réponse conforme au schéma du navigateur pour un administrateur. Bloc Vercel non configuré (aucun réseau).
 * Travaille sur une COPIE de la base ; comptes supprimés dans afterAll.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it, vi } from "vitest";
import { adminStatisticsSchema } from "../../src/lib/api-responses";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;
type Account = { id: string; token: string };

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let db: Awaited<ReturnType<typeof openDatabaseCopy>> | null = null;
let prisma: Prisma;
let route: typeof import("../../src/app/api/admin/statistics/route");
let sessionCookie: string;
let admin: Account;
let member: Account;
const userIds: string[] = [];

function request(account: Account | null, days = "30") {
  const headers = new Headers();
  if (account) headers.set("cookie", `${sessionCookie}=${encodeURIComponent(account.token)}`);
  return new Request(`http://127.0.0.1/api/admin/statistics?days=${days}`, { headers });
}

beforeAll(async () => {
  vi.stubEnv("VERCEL_ANALYTICS_TOKEN", "");
  db = await openDatabaseCopy("cptcg-admin-stats-");
  prisma = db.prisma;
  route = await import("../../src/app/api/admin/statistics/route");
  const auth = await import("../../src/lib/auth");
  sessionCookie = auth.SESSION_COOKIE;
  const makeAccount = async (label: string) => {
    const user = await auth.registerAccount({
      email: `admin.stats.${label}.${stamp}@example.com`,
      password: "motdepasse-robuste",
      displayName: `Admin stats ${label}`,
    });
    userIds.push(user.id);
    return { id: user.id, token: (await auth.createSession(user.id)).token };
  };
  admin = await makeAccount("admin");
  member = await makeAccount("member");
  // Copie de la base : le rôle administrateur n'est posé que sur ce compte jetable.
  await prisma.user.update({ where: { id: admin.id }, data: { role: "admin" } });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  try {
    if (prisma && userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  } finally {
    await db?.cleanup();
  }
});

describe("GET /api/admin/statistics", () => {
  it("refuse sans compte (401) et pour un compte non administrateur (403)", async () => {
    assert.equal((await route.GET(request(null))).status, 401);
    const forbidden = await route.GET(request(member));
    assert.equal(forbidden.status, 403);
    assert.equal(JSON.stringify(await forbidden.json()).includes("audience"), false);
  });

  it("refuse une période inconnue (400)", async () => {
    for (const days of ["45", "abc", ""]) assert.equal((await route.GET(request(admin, days))).status, 400, days);
  });

  it("répond à un administrateur, conforme au schéma du navigateur", async () => {
    for (const days of ["7", "30", "90"]) {
      const response = await route.GET(request(admin, days));
      assert.equal(response.status, 200);
      const body = adminStatisticsSchema.parse(await response.json());
      assert.equal(body.days, Number(days));
      assert.equal(body.vercel.status, "unconfigured");
    }
  });
});
