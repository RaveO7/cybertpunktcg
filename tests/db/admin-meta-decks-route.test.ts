/**
 * Import des decks méta depuis /admin (src/app/api/admin/meta-decks/route.ts) : refusé sans compte et hors
 * administrateurs, lancé pour un administrateur. Le réseau est simulé (robots.txt qui interdit tout) : aucune
 * requête ne part vers le site source. Travaille sur une COPIE de la base ; comptes supprimés dans afterAll.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, it, vi } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;
type Account = { id: string; token: string };

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let db: Awaited<ReturnType<typeof openDatabaseCopy>> | null = null;
let prisma: Prisma;
let route: typeof import("../../src/app/api/admin/meta-decks/route");
let sessionCookie: string;
let admin: Account;
let member: Account;
const userIds: string[] = [];
const fetched: string[] = [];

function request(method: "GET" | "POST", account: Account | null) {
  const headers = new Headers();
  if (account) headers.set("cookie", `${sessionCookie}=${encodeURIComponent(account.token)}`);
  return new Request("http://127.0.0.1/api/admin/meta-decks", { method, headers });
}

beforeAll(async () => {
  db = await openDatabaseCopy("cptcg-admin-meta-");
  prisma = db.prisma;
  route = await import("../../src/app/api/admin/meta-decks/route");
  const auth = await import("../../src/lib/auth");
  sessionCookie = auth.SESSION_COOKIE;
  const makeAccount = async (label: string) => {
    const user = await auth.registerAccount({
      email: `admin.meta.${label}.${stamp}@example.com`,
      password: "motdepasse-robuste",
      displayName: `Admin meta ${label}`,
    });
    userIds.push(user.id);
    return { id: user.id, token: (await auth.createSession(user.id)).token };
  };
  admin = await makeAccount("admin");
  member = await makeAccount("member");
  // Copie de la base : le rôle administrateur n'est posé que sur ce compte jetable.
  await prisma.user.update({ where: { id: admin.id }, data: { role: "admin" } });
  // Site source simulé : tout est interdit, l'import échoue avant toute lecture de page.
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    fetched.push(String(input instanceof Request ? input.url : input));
    return new Response("User-agent: *\nDisallow: /\n", { status: 200, headers: { "content-type": "text/plain" } });
  });
});

afterAll(async () => {
  vi.unstubAllGlobals();
  try {
    if (prisma && userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  } finally {
    await db?.cleanup();
  }
});

describe("/api/admin/meta-decks", () => {
  it("refuse sans compte et pour un compte non administrateur (403), sans rien lancer", async () => {
    for (const account of [null, member]) {
      assert.equal((await route.GET(request("GET", account))).status, 403);
      assert.equal((await route.POST(request("POST", account))).status, 403);
    }
    assert.deepEqual(fetched, []);
  });

  it("lance l'import pour un administrateur et note son passage", async () => {
    const response = await route.POST(request("POST", admin));
    assert.equal(response.status, 200);
    const body = (await response.json()) as { result: { status: string; reason?: string }; job: { lastRunAt: string; lastError: string | null } | null };
    assert.equal(body.result.status, "failed");
    assert.match(body.result.reason ?? "", /robots\.txt/);
    assert.ok(body.job?.lastRunAt);
    assert.match(body.job.lastError ?? "", /robots\.txt/);
    assert.ok(fetched.every((url) => url.endsWith("/robots.txt")));

    const status = (await (await route.GET(request("GET", admin))).json()) as { job: { lastRunAt: string } | null };
    assert.equal(status.job?.lastRunAt, body.job.lastRunAt);
  });
});
