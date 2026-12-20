/**
 * Carte des clics (GET /api/admin/click-map) : réservée aux administrateurs, pages classées par clics pour
 * l'appareil choisi, points et nombres de la page. Comptes et clics créés supprimés à la fin.
 */
import assert from "node:assert/strict";
import { afterAll, describe, it } from "vitest";
import { GET } from "../../src/app/api/admin/click-map/route";
import * as auth from "../../src/lib/auth";
import { prisma } from "../../src/lib/prisma";

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const userIds: string[] = [];

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.clickSample.deleteMany({ where: { path: { contains: stamp } } });
});

async function cookie(label: string, role?: string) {
  const user = await auth.registerAccount({ email: `clickmap.${label}.${stamp}@example.com`, password: "motdepasse-robuste", displayName: null });
  userIds.push(user.id);
  if (role) await prisma.user.update({ where: { id: user.id }, data: { role } });
  return `${auth.SESSION_COOKIE}=${encodeURIComponent((await auth.createSession(user.id)).token)}`;
}

const get = (query: string, session?: string) =>
  GET(new Request(`http://localhost:3000/api/admin/click-map?${query}`, { headers: session ? { cookie: session } : {} }));

describe("GET /api/admin/click-map", () => {
  it("refuse un visiteur et un membre non administrateur", async () => {
    assert.equal((await get("days=30&device=mobile")).status, 401);
    assert.equal((await get("days=30&device=mobile", await cookie("member"))).status, 403);
  });

  it("donne les points et nombres d'une page pour l'appareil choisi", async () => {
    const path = `/cartes/${stamp}`;
    const click = { day: "x", path, viewport: 390, x: 500, y: 100, target: "button", rage: false, dead: false };
    await prisma.clickSample.createMany({
      data: [
        { ...click, device: "mobile" },
        { ...click, device: "mobile", rage: true },
        { ...click, device: "mobile", dead: true, target: "other" },
        { ...click, device: "desktop" },
      ],
    });
    const response = await get(`days=7&device=mobile&path=${encodeURIComponent(path)}`, await cookie("admin", "admin"));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.path, path);
    assert.deepEqual([body.total, body.rage, body.dead], [3, 1, 1]);
    assert.equal(body.points.length, 3);
    assert.ok(body.pages.some((page: { key: string; count: number }) => page.key === path && page.count === 3));
    assert.equal((await get("days=7&device=tablet", await cookie("admin2", "admin"))).status, 400);
  });
});
