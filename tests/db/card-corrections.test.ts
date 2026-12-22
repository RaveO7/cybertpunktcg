/**
 * POST /api/card-corrections et purge des corrections de plus de deux ans. Travaille sur une COPIE de la base
 * SQLite : la purge supprime toutes les lignes anciennes, pas seulement celles du test.
 */
import assert from "node:assert/strict";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { openDatabaseCopy } from "../helpers/db-copy";

type Prisma = typeof import("../../src/lib/prisma").prisma;

let prisma: Prisma;
let corrections: typeof import("../../src/lib/card-corrections");
let post: typeof import("../../src/app/api/card-corrections/route").POST;
let cleanup: () => Promise<void>;
let cookie = "";
let userId = "";
let found = "";
let correct = "";

const ID = "3f0c8f5e-6d2f-4a53-9f0e-0d8a4c1b7e21:4";
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

beforeAll(async () => {
  ({ prisma, cleanup } = await openDatabaseCopy("card-corrections-"));
  corrections = await import("../../src/lib/card-corrections");
  ({ POST: post } = await import("../../src/app/api/card-corrections/route"));
  const auth = await import("../../src/lib/auth");
  const user = await auth.registerAccount({ email: "corrections@example.com", password: "motdepasse-robuste", displayName: null });
  userId = user.id;
  cookie = `${auth.SESSION_COOKIE}=${encodeURIComponent((await auth.createSession(userId)).token)}`;
  [found, correct] = (await prisma.printing.findMany({ take: 2, select: { id: true } })).map(({ id }) => id);
});
afterAll(async () => {
  await cleanup();
});
beforeEach(async () => {
  await prisma.cardCorrection.deleteMany();
});

function send(body: object, headers: Record<string, string> = { cookie }) {
  const correction = { id: ID, foundPrintingId: found, correctPrintingId: correct, crop: JPEG.toString("base64"), ...body };
  return post(
    new Request("http://localhost:3000/api/card-corrections", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(correction),
    }),
  );
}

describe("POST /api/card-corrections", () => {
  it("enregistre la correction et le morceau de photo, sans le compte", async () => {
    assert.equal((await send({})).status, 204);
    const row = await prisma.cardCorrection.findUniqueOrThrow({ where: { id: ID } });
    assert.equal(row.foundPrintingId, found);
    assert.equal(row.correctPrintingId, correct);
    assert.deepEqual(Buffer.from(row.crop), JPEG);
    assert.ok(!JSON.stringify(row).includes(userId));
  });

  it("garde la dernière réponse pour une même carte, et accepte une carte ratée", async () => {
    await send({});
    await send({ foundPrintingId: null, correctPrintingId: found });
    const rows = await prisma.cardCorrection.findMany({ select: { foundPrintingId: true, correctPrintingId: true } });
    assert.deepEqual(rows, [{ foundPrintingId: null, correctPrintingId: found }]);
  });

  it("refuse un visiteur, une impression inconnue et un fichier qui n'est pas un JPEG", async () => {
    assert.equal((await send({}, {})).status, 401);
    assert.equal((await send({ correctPrintingId: "inconnue" })).status, 400);
    assert.equal((await send({ crop: Buffer.from("<svg/>").toString("base64") })).status, 400);
    assert.equal((await send({ id: "x" })).status, 400);
    assert.equal(await prisma.cardCorrection.count(), 0);
  });
});

describe("purgeOldCardCorrections", () => {
  it("supprime les corrections de plus de deux ans et garde les autres", async () => {
    const now = new Date("2028-12-31T12:00:00Z");
    const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const base = { correctPrintingId: correct, crop: Uint8Array.from(JPEG) };
    await prisma.cardCorrection.createMany({
      data: [
        { ...base, id: "ancienne", createdAt: daysAgo(731) },
        { ...base, id: "recente", createdAt: daysAgo(729) },
      ],
    });
    assert.equal(await corrections.purgeOldCardCorrections(now), 1);
    assert.deepEqual(await prisma.cardCorrection.findMany({ select: { id: true } }), [{ id: "recente" }]);
  });
});
