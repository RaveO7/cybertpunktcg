/** POST /api/listing-photos et /photo : session, liens refusés, réponses du site (aucun réseau). */
import assert from "node:assert/strict";
import { afterAll, beforeAll, beforeEach, describe, it, vi } from "vitest";
import type { PublicFetch, PublicResponse } from "../../src/lib/listing/public-fetch";
import { openDatabaseCopy } from "../helpers/db-copy";

const site = vi.hoisted(() => ({ fetch: vi.fn<PublicFetch>() }));
vi.mock("../../src/lib/listing/public-fetch", async (original) => ({
  ...(await original<typeof import("../../src/lib/listing/public-fetch")>()),
  fetchPublic: site.fetch,
}));

const LINK = "https://www.vinted.fr/items/1";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]);

let cleanup: () => Promise<void>;
let post: typeof import("../../src/app/api/listing-photos/route").POST;
let postPhoto: typeof import("../../src/app/api/listing-photos/photo/route").POST;
let cookie = "";

beforeAll(async () => {
  ({ cleanup } = await openDatabaseCopy("listing-photos-"));
  ({ POST: post } = await import("../../src/app/api/listing-photos/route"));
  ({ POST: postPhoto } = await import("../../src/app/api/listing-photos/photo/route"));
  const auth = await import("../../src/lib/auth");
  const user = await auth.registerAccount({ email: "annonce@example.com", password: "motdepasse-robuste", displayName: null });
  cookie = `${auth.SESSION_COOKIE}=${encodeURIComponent((await auth.createSession(user.id)).token)}`;
});
afterAll(async () => {
  await cleanup();
});
beforeEach(() => {
  site.fetch.mockReset();
});

function send(route: typeof post, body: object, headers: Record<string, string> = { cookie }) {
  return route(new Request("http://localhost:3000/api/listing-photos", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }));
}

function answer(body: string | Buffer): PublicResponse {
  return { status: "ok", url: new URL(LINK), contentType: "", body: Buffer.from(body) };
}

describe("POST /api/listing-photos", () => {
  it("rend le titre et les photos de l'annonce", async () => {
    site.fetch.mockResolvedValue(answer('<meta property="og:title" content="Lot"><meta property="og:image" content="https://img.example.com/1">'));
    const response = await send(post, { link: `Regarde ${LINK}` });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { title: "Lot", photos: ["https://img.example.com/1"] });
    assert.equal(site.fetch.mock.calls[0][0].href, LINK);
  });

  it("refuse un visiteur et un lien vers une machine, sans rien demander au réseau", async () => {
    assert.equal((await send(post, { link: LINK }, {})).status, 401);
    assert.equal((await send(postPhoto, { url: LINK }, {})).status, 401);
    assert.equal((await send(post, { link: "https://169.254.169.254/latest" })).status, 400);
    assert.equal((await send(postPhoto, { url: "https://127.0.0.1/" })).status, 400);
    assert.equal(site.fetch.mock.calls.length, 0);
  });

  it("dit pourquoi l'annonce n'a pas pu être lue, et garde la cause sans l'adresse de l'annonce", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const cases: [PublicResponse, number, RegExp][] = [
      [{ status: "http", code: 403 }, 422, /captures d’écran/],
      [{ status: "http", code: 410 }, 404, /introuvable/],
      [{ status: "http", code: 500 }, 422, /Impossible d’ouvrir/],
      [{ status: "error", reason: "délai" }, 422, /Impossible d’ouvrir/],
      [answer("<title>Vide</title>"), 422, /Aucune photo/],
    ];
    for (const [response, status, message] of cases) {
      site.fetch.mockResolvedValue(response);
      const result = await send(post, { link: LINK });
      assert.equal(result.status, status);
      assert.match((await result.json()).error, message);
    }
    assert.deepEqual(warn.mock.calls[0], ["Annonce non lue", { host: "www.vinted.fr", cause: 403 }]);
    assert.equal(warn.mock.calls.length, 4);
    warn.mockRestore();
  });
});

describe("POST /api/listing-photos/photo", () => {
  it("rend une image, et refuse tout autre contenu même annoncé comme image", async () => {
    site.fetch.mockResolvedValue(answer(PNG));
    const response = await send(postPhoto, { url: LINK });
    assert.deepEqual(await response.json(), { type: "image/png", data: PNG.toString("base64") });

    site.fetch.mockResolvedValue({ ...answer("<svg/>"), contentType: "image/png" } as PublicResponse);
    assert.equal((await send(postPhoto, { url: LINK })).status, 422);
  });
});
