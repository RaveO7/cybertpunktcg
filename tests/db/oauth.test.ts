/**
 * Connexion OAuth (Google, Apple) : démarrage, state signé, callback.
 * Aucune requête réseau réelle : `fetch` est remplacé par un faux fournisseur.
 */
import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it, vi } from "vitest";
import { GET as providersRoute } from "../../src/app/api/auth/oauth/route";
import { GET as startRoute, POST as linkRoute } from "../../src/app/api/auth/oauth/[provider]/route";
import {
  GET as callbackGet,
  POST as callbackPost,
} from "../../src/app/api/auth/oauth/[provider]/callback/route";
import { createSession, SESSION_COOKIE, registerAccount } from "../../src/lib/auth";
import { OAUTH_STATE_COOKIE, createOAuthState, verifyOAuthState } from "../../src/lib/oauth";
import { prisma } from "../../src/lib/prisma";
import { GET as accountRoute } from "../../src/app/api/auth/account/route";
import { cleanupCreatedRateLimits } from "../helpers/rate-limit";

const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const STATE_SECRET = `secret-de-test-${stamp}-0123456789`;
const GOOGLE_ID = `google-client-${stamp}`;
const APPLE_ID = `com.example.classeur.${stamp}`;
const createdUserIds: string[] = [];

const ENV_KEYS = [
  "OAUTH_STATE_SECRET",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "APPLE_CLIENT_ID",
  "APPLE_TEAM_ID",
  "APPLE_KEY_ID",
  "APPLE_PRIVATE_KEY",
  "APP_URL",
  "TRUST_PROXY",
] as const;
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

function setEnv(values: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>>) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

const ORIGIN = "https://classeur.example.com";
const applePem = generateKeyPairSync("ec", { namedCurve: "P-256" })
  .privateKey.export({ type: "pkcs8", format: "pem" })
  .toString();

function configureAll() {
  setEnv({
    OAUTH_STATE_SECRET: STATE_SECRET,
    GOOGLE_CLIENT_ID: GOOGLE_ID,
    GOOGLE_CLIENT_SECRET: `google-secret-${stamp}`,
    APPLE_CLIENT_ID: APPLE_ID,
    APPLE_TEAM_ID: "TEAMID1234",
    APPLE_KEY_ID: "KEYID12345",
    APPLE_PRIVATE_KEY: applePem,
    APP_URL: ORIGIN,
    TRUST_PROXY: undefined,
  });
}

/** Faux fournisseur : chaque test décrit les réponses ; toute autre URL fait échouer le test. */
type FakeReply = { status?: number; body: unknown };
let replies: Record<string, FakeReply | ((init?: RequestInit) => FakeReply)> = {};
const fetchCalls: { url: string; init?: RequestInit }[] = [];
const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  fetchCalls.push({ url, init });
  const reply = replies[url];
  if (!reply) throw new Error(`requête réseau inattendue: ${url}`);
  const { status = 200, body } = typeof reply === "function" ? reply(init) : reply;
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
});

const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO = "https://openidconnect.googleapis.com/v1/userinfo";
const APPLE_TOKEN = "https://appleid.apple.com/auth/token";

function googleProfile(profile: Record<string, unknown>) {
  replies = {
    [GOOGLE_TOKEN]: { body: { access_token: `access-${stamp}` } },
    [GOOGLE_USERINFO]: { body: profile },
  };
}

function fakeJwt(claims: Record<string, unknown>) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256" })}.${part(claims)}.signature`;
}

function appleClaims(claims: Record<string, unknown>) {
  replies = { [APPLE_TOKEN]: { body: { id_token: fakeJwt(claims) } } };
}

function signedState(payload: Record<string, unknown>, secret = STATE_SECRET) {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

function context(provider: string) {
  return { params: Promise.resolve({ provider }) };
}

/** Cookie du state tel que le navigateur le renverrait (null : aucun cookie). */
function stateCookieHeader(cookie: string | null | undefined): Record<string, string> {
  return cookie ? { cookie: `${OAUTH_STATE_COOKIE}=${encodeURIComponent(cookie)}` } : {};
}

/** Par défaut, le navigateur est celui qui a démarré la connexion : il renvoie le state en cookie. */
function callback(provider: string, params: Record<string, string>, cookie: string | null | undefined = params.state) {
  const url = new URL(`http://127.0.0.1/api/auth/oauth/${provider}/callback`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return callbackGet(new Request(url, { headers: stateCookieHeader(cookie) }), context(provider));
}

function applePost(params: Record<string, string>, provider = "apple", cookie: string | null | undefined = params.state) {
  const form = new FormData();
  for (const [key, value] of Object.entries(params)) form.set(key, value);
  return callbackPost(
    new Request(`http://127.0.0.1/api/auth/oauth/${provider}/callback`, {
      method: "POST",
      body: form,
      headers: stateCookieHeader(cookie),
    }),
    context(provider),
  );
}

/** Le cookie du state est effacé par toute réponse du callback. */
function expectStateCookieCleared(response: Response) {
  const line = response.headers.getSetCookie().find((item) => item.startsWith(`${OAUTH_STATE_COOKIE}=`));
  assert.ok(line, "le callback doit effacer le cookie du state");
  assert.match(line, /Max-Age=0/i);
}

function location(response: Response) {
  const raw = response.headers.get("location");
  assert.ok(raw, `redirection attendue (statut ${response.status})`);
  return new URL(raw);
}

/** Échec : retour à la page de connexion avec un message, sans cookie de session. */
function expectFailure(response: Response, message: RegExp) {
  assert.ok([302, 303, 307].includes(response.status), `redirection attendue, reçu ${response.status}`);
  const target = location(response);
  assert.equal(target.origin, ORIGIN);
  assert.equal(target.pathname, "/fr/connexion");
  assert.match(target.searchParams.get("authError") ?? "", message);
  assert.equal(
    response.headers.getSetCookie().some((line) => line.startsWith(`${SESSION_COOKIE}=`) && !/Max-Age=0/i.test(line)),
    false,
    "aucune session ouverte",
  );
}

/** Succès : retour à l'accueil connecté. Renvoie l'utilisateur de la nouvelle session. */
async function expectSuccess(response: Response) {
  assert.ok([302, 303, 307].includes(response.status), `redirection attendue, reçu ${response.status}`);
  const target = location(response);
  assert.equal(target.toString(), `${ORIGIN}/fr`, `échec inattendu : ${target.searchParams.get("authError")}`);
  const line = response.headers.getSetCookie().find((item) => item.startsWith(`${SESSION_COOKIE}=`));
  assert.ok(line, "cookie de session posé");
  assert.match(line, /HttpOnly/i);
  assert.match(line, /Secure/i, "APP_URL en https : cookie Secure");
  const token = decodeURIComponent(line.split(";")[0].slice(SESSION_COOKIE.length + 1));
  const { createHash } = await import("node:crypto");
  const session = await prisma.session.findUnique({
    where: { tokenHash: createHash("sha256").update(token).digest("hex") },
    include: { user: true },
  });
  assert.ok(session, "session enregistrée");
  if (!createdUserIds.includes(session.userId)) createdUserIds.push(session.userId);
  return session.user;
}

beforeAll(() => {
  vi.stubGlobal("fetch", fakeFetch);
});

beforeEach(() => {
  configureAll();
  replies = {};
  fetchCalls.length = 0;
});

afterEach(() => {
  setEnv(savedEnv);
});

afterAll(async () => {
  vi.unstubAllGlobals();
  setEnv(savedEnv);
  // Comptes créés par OAuth : tous portent le marqueur de cette exécution.
  const marked = await prisma.user.findMany({ where: { email: { contains: stamp } }, select: { id: true } });
  const ids = [...new Set([...createdUserIds, ...marked.map((user) => user.id)])];
  if (ids.length) await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe("fournisseurs disponibles", () => {
  it("liste seulement les fournisseurs entièrement configurés", async () => {
    assert.deepEqual(await (await providersRoute()).json(), { google: true, apple: true, passwordReset: false });
    setEnv({ GOOGLE_CLIENT_SECRET: "  ", APPLE_KEY_ID: undefined });
    assert.deepEqual(await (await providersRoute()).json(), { google: false, apple: false, passwordReset: false });
  });
});

describe("démarrage de la connexion", () => {
  it("fournisseur inconnu → 404, non configuré → 503", async () => {
    for (const provider of ["github", "GOOGLE", "", "__proto__"]) {
      const response = await startRoute(new Request("http://127.0.0.1/api/auth/oauth/x"), context(provider));
      assert.equal(response.status, 404, `fournisseur « ${provider} »`);
    }
    setEnv({ GOOGLE_CLIENT_ID: undefined });
    const response = await startRoute(new Request("http://127.0.0.1/api/auth/oauth/google"), context("google"));
    assert.equal(response.status, 503);
  });

  it("sans secret de state suffisant → 503", async () => {
    setEnv({ OAUTH_STATE_SECRET: undefined, GOOGLE_CLIENT_SECRET: "court", APPLE_CLIENT_ID: undefined });
    const response = await startRoute(new Request("http://127.0.0.1/api/auth/oauth/google"), context("google"));
    assert.equal(response.status, 503);
    assert.match(((await response.json()) as { error: string }).error, /secret/i);
  });

  it("Google : redirection vers le fournisseur avec un state vérifiable", async () => {
    const response = await startRoute(
      new Request("http://127.0.0.1/api/auth/oauth/google?localUserId=abcdefgh1234"),
      context("google"),
    );
    const target = location(response);
    assert.equal(target.origin + target.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(target.searchParams.get("client_id"), GOOGLE_ID);
    assert.equal(target.searchParams.get("redirect_uri"), `${ORIGIN}/api/auth/oauth/google/callback`);
    assert.equal(target.searchParams.get("response_type"), "code");
    const state = target.searchParams.get("state");
    assert.ok(state);
    assert.deepEqual(verifyOAuthState(state, "google"), { provider: "google", localUserId: "abcdefgh1234", linkUserId: null });
    const cookie = response.headers.getSetCookie().find((line) => line.startsWith(`${OAUTH_STATE_COOKIE}=`));
    assert.ok(cookie, "le state est lié au navigateur par un cookie");
    assert.equal(decodeURIComponent(cookie.split(";")[0].slice(OAUTH_STATE_COOKIE.length + 1)), state);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Path=\/api\/auth\/oauth/i);
    assert.match(cookie, /Max-Age=600/i);
    // form_post Apple cross-site : le cookie doit partir avec, donc SameSite=None + Secure en HTTPS.
    assert.match(cookie, /SameSite=None/i);
    assert.match(cookie, /Secure/i);
    assert.equal(verifyOAuthState(state, "apple"), null, "un state Google n'est pas valable pour Apple");
    assert.equal(fetchCalls.length, 0, "aucun appel réseau au démarrage");
  });

  it("Apple : form_post ; localUserId invalide écarté du state", async () => {
    const response = await startRoute(
      new Request("http://127.0.0.1/api/auth/oauth/apple?localUserId=%3Cscript%3E"),
      context("apple"),
    );
    const target = location(response);
    assert.equal(target.origin, "https://appleid.apple.com");
    assert.equal(target.searchParams.get("response_mode"), "form_post");
    assert.equal(target.searchParams.get("client_id"), APPLE_ID);
    assert.deepEqual(verifyOAuthState(target.searchParams.get("state"), "apple"), {
      provider: "apple",
      localUserId: null,
      linkUserId: null,
    });
  });

  it("le redirect_uri ignore un x-forwarded-host non approuvé", async () => {
    setEnv({ APP_URL: undefined });
    const response = await startRoute(
      new Request("http://127.0.0.1:3000/api/auth/oauth/google", { headers: { "x-forwarded-host": "evil.example" } }),
      context("google"),
    );
    assert.equal(
      location(response).searchParams.get("redirect_uri"),
      "http://127.0.0.1:3000/api/auth/oauth/google/callback",
    );
  });
});

describe("vérification du state", () => {
  it("refuse state absent, mal formé, falsifié, expiré ou d'un autre fournisseur", () => {
    const valid = createOAuthState("google", null);
    const [body, signature] = valid.split(".");
    const future = Date.now() + 60_000;
    const cases: [string, string | null][] = [
      ["absent", null],
      ["vide", ""],
      ["sans signature", body],
      ["point initial", `.${signature}`],
      // Premier caractère changé : ses 6 bits comptent tous, alors qu'un « AA » final pouvait redonner
      // les mêmes octets (bits de remplissage) ou la signature d'origine, et rendre le test instable.
      ["signature modifiée", `${body}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`],
      ["signature tronquée", `${body}.${signature.slice(0, 10)}`],
      ["corps modifié", `${Buffer.from(JSON.stringify({ n: "x", p: "google", l: null, e: future + 1 })).toString("base64url")}.${signature}`],
      ["autre secret", signedState({ n: "x", p: "google", l: null, e: future }, "un-autre-secret-assez-long")],
      ["expiré", signedState({ n: "x", p: "google", l: null, e: Date.now() - 1 })],
      ["sans expiration", signedState({ n: "x", p: "google", l: null })],
      ["expiration texte", signedState({ n: "x", p: "google", l: null, e: String(future) })],
      ["autre fournisseur", signedState({ n: "x", p: "apple", l: null, e: future })],
      ["fournisseur inconnu", signedState({ n: "x", p: "github", l: null, e: future })],
      ["corps non JSON", `${Buffer.from("pas du json").toString("base64url")}.${createHmac("sha256", STATE_SECRET).update(Buffer.from("pas du json").toString("base64url")).digest("base64url")}`],
    ];
    for (const [label, state] of cases) {
      assert.equal(verifyOAuthState(state, "google"), null, `state ${label}`);
    }
    assert.ok(verifyOAuthState(valid, "google"), "le state d'origine reste valide");
    assert.deepEqual(
      verifyOAuthState(signedState({ n: "x", p: "google", l: "../../etc", e: future }), "google"),
      { provider: "google", localUserId: null, linkUserId: null },
      "localUserId invalide ignoré même signé",
    );
  });
});

describe.sequential("callback", () => {
  it("fournisseur inconnu ou non configuré : retour à l'accueil avec une erreur", async () => {
    expectFailure(await callback("github", { code: "c", state: "s" }), /^unknownProvider$/);
    setEnv({ APPLE_PRIVATE_KEY: undefined });
    expectFailure(await callback("apple", { code: "c", state: createOAuthState("apple", null) }), /^notConfigured$/);
    assert.equal(fetchCalls.length, 0);
  });

  it("annulation, code ou state manquant, state invalide : aucun appel au fournisseur", async () => {
    const state = createOAuthState("google", null);
    expectFailure(await callback("google", { error: "access_denied", code: "c", state }), /^cancelled$/);
    expectFailure(await callback("google", { state }), /^invalidResponse$/);
    expectFailure(await callback("google", { code: "c" }), /^invalidResponse$/);
    expectFailure(await callback("google", { code: "c", state: "falsifie.signature" }), /^expired$/);
    expectFailure(
      await callback("google", { code: "c", state: signedState({ n: "x", p: "google", l: null, e: Date.now() - 1000 }) }),
      /^expired$/,
    );
    expectFailure(await callback("google", { code: "c", state: createOAuthState("apple", null) }), /^expired$/);
    assert.equal(fetchCalls.length, 0, "aucun échange de code sans state valide");
  });

  it("POST sans formulaire : refusé", async () => {
    const response = await callbackPost(
      new Request("http://127.0.0.1/api/auth/oauth/apple/callback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
      context("apple"),
    );
    expectFailure(response, /^cancelled$/);
  });

  it("Google : crée le compte, ouvre la session, puis retrouve le même compte", async () => {
    const email = `oauth.google.${stamp}@example.com`;
    googleProfile({ sub: `google-${stamp}`, email: email.toUpperCase(), email_verified: true, name: "Joueur Google" });
    const user = await expectSuccess(await callback("google", { code: "code-1", state: createOAuthState("google", null) }));
    assert.equal(user.email, email, "e-mail normalisé");
    assert.equal(user.displayName, "Joueur Google");
    assert.equal(user.passwordHash, null);
    const link = await prisma.oAuthAccount.findFirst({ where: { userId: user.id } });
    assert.equal(link?.provider, "google");
    assert.equal(link?.providerUserId, `google-${stamp}`);

    const tokenCall = fetchCalls.find((call) => call.url === GOOGLE_TOKEN);
    const sent = new URLSearchParams(String(tokenCall?.init?.body));
    assert.equal(sent.get("code"), "code-1");
    assert.equal(sent.get("redirect_uri"), `${ORIGIN}/api/auth/oauth/google/callback`);
    assert.equal(sent.get("grant_type"), "authorization_code");

    googleProfile({ sub: `google-${stamp}`, email, email_verified: true, name: "Autre nom" });
    const again = await expectSuccess(await callback("google", { code: "code-2", state: createOAuthState("google", null) }));
    assert.equal(again.id, user.id, "même identité Google = même compte");
    assert.equal(await prisma.oAuthAccount.count({ where: { userId: user.id } }), 1);
  });

  it("un state déjà utilisé est refusé (cookie effacé après le premier callback)", async () => {
    const email = `oauth.replay.${stamp}@example.com`;
    const state = createOAuthState("google", null);
    googleProfile({ sub: `google-replay-${stamp}`, email, email_verified: true });
    const first = await callback("google", { code: "code-a", state });
    await expectSuccess(first);
    expectStateCookieCleared(first);
    googleProfile({ sub: `google-replay-${stamp}`, email, email_verified: true });
    // Le navigateur a perdu le cookie : rejouer le même lien échoue.
    expectFailure(await callback("google", { code: "code-b", state }, null), /^expired$/);
  });

  it("login CSRF : un lien de callback ouvert dans un autre navigateur est refusé", async () => {
    const attackerState = createOAuthState("google", null);
    const victimState = createOAuthState("google", null);
    googleProfile({ sub: `google-csrf-${stamp}`, email: `oauth.csrf.${stamp}@example.com`, email_verified: true });
    // Victime sans cookie, ou avec le cookie de sa propre tentative.
    expectFailure(await callback("google", { code: "c", state: attackerState }, null), /^expired$/);
    expectFailure(await callback("google", { code: "c", state: attackerState }, victimState), /^expired$/);
    expectFailure(await applePost({ code: "c", state: createOAuthState("apple", null) }, "apple", null), /^expired$/);
    assert.equal(fetchCalls.length, 0, "aucun échange de code sans cookie correspondant");
    assert.equal(await prisma.user.count({ where: { email: `oauth.csrf.${stamp}@example.com` } }), 0);
  });

  it("le cookie du state est effacé même en cas d'échec", async () => {
    expectStateCookieCleared(await callback("google", { error: "access_denied", code: "c", state: createOAuthState("google", null) }));
    expectStateCookieCleared(await callback("google", { code: "c", state: "falsifie.signature" }));
  });

  it("Google : e-mail non vérifié, compte existant, erreurs du fournisseur", async () => {
    googleProfile({ sub: `google-unverified-${stamp}`, email: `oauth.nv.${stamp}@example.com`, email_verified: false });
    expectFailure(await callback("google", { code: "c", state: createOAuthState("google", null) }), /^emailRequired$/);
    assert.equal(await prisma.user.count({ where: { email: `oauth.nv.${stamp}@example.com` } }), 0);

    const existingEmail = `oauth.existant.${stamp}@example.com`;
    const existing = await registerAccount({ email: existingEmail, password: "motdepasse-robuste", displayName: "Existant" });
    createdUserIds.push(existing.id);
    googleProfile({ sub: `google-thief-${stamp}`, email: existingEmail, email_verified: true });
    expectFailure(await callback("google", { code: "c", state: createOAuthState("google", null) }), /^accountExists$/);
    assert.equal(await prisma.oAuthAccount.count({ where: { userId: existing.id } }), 0, "aucune liaison silencieuse");

    replies = { [GOOGLE_TOKEN]: { status: 400, body: { error: "invalid_grant" } } };
    expectFailure(await callback("google", { code: "c", state: createOAuthState("google", null) }), /^failed$/);
    replies = { [GOOGLE_TOKEN]: { body: {} } };
    expectFailure(await callback("google", { code: "c", state: createOAuthState("google", null) }), /^failed$/);
    googleProfile({ email: `oauth.nosub.${stamp}@example.com` });
    expectFailure(await callback("google", { code: "c", state: createOAuthState("google", null) }), /^failed$/);
    replies = {
      [GOOGLE_TOKEN]: { body: { access_token: "a" } },
      [GOOGLE_USERINFO]: { status: 500, body: {} },
    };
    expectFailure(await callback("google", { code: "c", state: createOAuthState("google", null) }), /^failed$/);
  });

  it("Apple : form_post, nom du premier envoi, client_secret signé", async () => {
    const email = `oauth.apple.${stamp}@example.com`;
    appleClaims({
      iss: "https://appleid.apple.com",
      aud: APPLE_ID,
      sub: `apple-${stamp}`,
      email,
      email_verified: "true",
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    const user = await expectSuccess(
      await applePost({
        code: "apple-code",
        state: createOAuthState("apple", null),
        user: JSON.stringify({ name: { firstName: "Judy", lastName: "Alvarez" } }),
      }),
    );
    assert.equal(user.email, email);
    assert.equal(user.displayName, "Judy Alvarez");
    const sent = new URLSearchParams(String(fetchCalls[0]?.init?.body));
    assert.equal(sent.get("client_id"), APPLE_ID);
    const secret = sent.get("client_secret") ?? "";
    assert.equal(secret.split(".").length, 3, "client_secret au format JWT");
    const claims = JSON.parse(Buffer.from(secret.split(".")[1], "base64url").toString("utf8")) as Record<string, unknown>;
    assert.equal(claims.sub, APPLE_ID);
    assert.equal(claims.aud, "https://appleid.apple.com");
  });

  it("Apple : jeton d'un autre émetteur, d'une autre application ou expiré refusé", async () => {
    const base = {
      iss: "https://appleid.apple.com",
      aud: APPLE_ID,
      sub: `apple-bad-${stamp}`,
      email: `oauth.applebad.${stamp}@example.com`,
      exp: Math.floor(Date.now() / 1000) + 600,
    };
    for (const claims of [
      { ...base, iss: "https://evil.example" },
      { ...base, aud: "com.autre.application" },
      { ...base, exp: Math.floor(Date.now() / 1000) - 10 },
      { ...base, sub: undefined },
    ]) {
      appleClaims(claims);
      expectFailure(await applePost({ code: "c", state: createOAuthState("apple", null) }), /^failed$/);
    }
    appleClaims({ ...base, email_verified: "false" });
    expectFailure(await applePost({ code: "c", state: createOAuthState("apple", null) }), /^emailRequired$/);
    replies = { [APPLE_TOKEN]: { body: { id_token: "pas-un-jwt" } } };
    expectFailure(await applePost({ code: "c", state: createOAuthState("apple", null) }), /^failed$/);
    assert.equal(await prisma.user.count({ where: { email: base.email } }), 0);
  });

  it("Apple : un state Google est refusé", async () => {
    expectFailure(await applePost({ code: "c", state: createOAuthState("google", null) }), /^expired$/);
    assert.equal(fetchCalls.length, 0);
  });
});

describe("liaison à un compte connecté", () => {
  cleanupCreatedRateLimits();

  async function member(name: string) {
    const user = await registerAccount({ email: `${name}.${stamp}@example.com`, password: "mot-de-passe-test", displayName: null });
    return { id: user.id, cookie: `${SESSION_COOKIE}=${(await createSession(user.id)).token}` };
  }

  /** Départ depuis les paramètres, puis retour de Google avec l'identité `sub`. */
  async function link(cookie: string, sub: string) {
    const start = await linkRoute(new Request("http://127.0.0.1/api/auth/oauth/google", { method: "POST", headers: { cookie } }), context("google"));
    assert.equal(start.status, 200);
    const state = new URL(((await start.json()) as { url: string }).url).searchParams.get("state");
    assert.ok(state);
    googleProfile({ sub, email: `google.${sub}@example.com`, email_verified: true });
    return location(await callback("google", { code: "code", state }));
  }

  it("sans session : refusée", async () => {
    const response = await linkRoute(new Request("http://127.0.0.1/api/auth/oauth/google", { method: "POST" }), context("google"));
    assert.equal(response.status, 401);
  });

  it("lie l'identité au compte, puis la refuse à un autre", async () => {
    const [owner, intruder] = [await member("lien"), await member("lien-autre")];
    const sub = `lien-${stamp}`;
    const target = await link(owner.cookie, sub);
    assert.equal(target.pathname, "/fr/parametres/compte");
    assert.equal(target.searchParams.get("authError"), null);
    const access = await (await accountRoute(new Request("http://127.0.0.1/api/auth/account", { headers: { cookie: owner.cookie } }))).json();
    assert.deepEqual(access, { hasPassword: true, providers: [{ provider: "google", linked: true }, { provider: "apple", linked: false }] });

    const refused = await link(intruder.cookie, sub);
    assert.equal(refused.pathname, "/fr/parametres/compte");
    assert.equal(refused.searchParams.get("authError"), "alreadyLinked");
    const links = await prisma.oAuthAccount.findMany({ where: { providerUserId: sub } });
    assert.deepEqual(links.map((entry) => entry.userId), [owner.id]);
  });

  it("annulée chez Google : retour aux paramètres", async () => {
    const { id } = await member("lien-annule");
    const target = location(await callback("google", { error: "access_denied", state: createOAuthState("google", null, id) }));
    assert.equal(target.pathname, "/fr/parametres/compte");
    assert.equal(target.searchParams.get("authError"), "cancelled");
  });
});
