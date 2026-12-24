// Mot de passe oublié et changement de mot de passe. Aucun e-mail réel : `fetch` est remplacé.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PUT as change } from "../../src/app/api/auth/password/route";
import { POST as forgot } from "../../src/app/api/auth/password/forgot/route";
import { POST as reset } from "../../src/app/api/auth/password/reset/route";
import { POST as login } from "../../src/app/api/auth/login/route";
import { createSession, registerAccount, SESSION_COOKIE, userFromSessionToken } from "../../src/lib/auth";
import { prisma } from "../../src/lib/prisma";
import { cleanupCreatedRateLimits } from "../helpers/rate-limit";

const { background } = vi.hoisted(() => ({ background: [] as Promise<unknown>[] }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  // Hors d'une requête Next, `after` lève une erreur : tâche lancée ici et attendue par le test.
  after: (task: () => Promise<unknown>) => void background.push(task()),
}));

const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const OLD = "ancien-mot-de-passe";
const NEW = "nouveau-mot-de-passe";
const mails: { to: string[]; subject: string; text: string }[] = [];
let count = 0;

cleanupCreatedRateLimits();

function request(path: string, body: unknown, { token, method = "POST" }: { token?: string; method?: string } = {}) {
  const headers = new Headers({ "content-type": "application/json" });
  if (token) headers.set("cookie", `${SESSION_COOKIE}=${token}`);
  return new Request(`http://attaquant.example.com/api/auth/${path}`, { method, headers, body: JSON.stringify(body) });
}

async function account() {
  const email = `mdp.${stamp}.${count++}@example.com`;
  const user = await registerAccount({ email, password: OLD, displayName: null });
  return { id: user.id, email };
}

/** Demande un lien et renvoie le jeton reçu par e-mail. */
async function requestToken(email: string) {
  const response = await forgot(request("password/forgot", { email }));
  expect(response.status).toBe(200);
  await Promise.all(background.splice(0));
  return mails.at(-1)?.text.match(/#(\S+)/)?.[1] ?? "";
}

const resetWith = (token: string, password = NEW) => reset(request("password/reset", { token, password }));
const signIn = async (email: string, password: string) => (await login(request("login", { email, password }))).status;

beforeEach(async () => {
  mails.length = 0;
  // Limites par IP partagées par tous les tests (aucune IP ici) : repartent de zéro.
  await prisma.rateLimit.deleteMany({ where: { key: { in: ["login:local", "password-forgot:local", "password-reset:local"] } } });
  vi.stubEnv("RESEND_API_KEY", "cle-de-test");
  vi.stubEnv("EMAIL_FROM", "TCG <test@example.com>");
  vi.stubEnv("APP_URL", "https://classeur.example.com");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(url).toBe("https://api.resend.com/emails");
    mails.push(JSON.parse(String(init.body)));
    return Response.json({ id: "x" });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { contains: stamp } } });
  await prisma.$disconnect();
});

describe("mot de passe oublié", () => {
  it("lien à l'adresse publique du site, jeton stocké en empreinte, utilisable une seule fois", async () => {
    const { id, email } = await account();
    const session = await createSession(id);
    const token = await requestToken(email);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toEqual([email]);
    expect(mails[0].text).toContain(`https://classeur.example.com/fr/connexion/mot-de-passe#${token}`);
    expect(mails[0].text).not.toContain("attaquant");
    expect((await prisma.passwordReset.findUniqueOrThrow({ where: { userId: id } })).tokenHash).not.toBe(token);

    expect(await (await resetWith(token)).json()).toEqual({ email });
    expect(await userFromSessionToken(session.token)).toBeNull();
    expect(await signIn(email, OLD)).toBe(401);
    expect(await signIn(email, NEW)).toBe(200);
    expect((await resetWith(token, "encore-un-autre")).status).toBe(400);
  });

  it("adresse inconnue : même réponse, aucun e-mail", async () => {
    const { email } = await account();
    const known = await forgot(request("password/forgot", { email }));
    const unknown = await forgot(request("password/forgot", { email: `inconnu.${stamp}@example.com` }));
    await Promise.all(background.splice(0));
    expect([unknown.status, await unknown.json()]).toEqual([known.status, await known.json()]);
    expect(mails).toHaveLength(1);
  });

  it("lien remplacé par un plus récent, ou expiré : refusé", async () => {
    const { id, email } = await account();
    const first = await requestToken(email);
    const second = await requestToken(email);
    expect((await resetWith(first)).status).toBe(400);
    await prisma.passwordReset.update({ where: { userId: id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await resetWith(second)).status).toBe(400);
    expect(await signIn(email, OLD)).toBe(200);
  });

  it("compte bloqué par des essais ratés : de nouveau accessible après la réinitialisation", async () => {
    const { email } = await account();
    for (let i = 0; i < 10; i++) await signIn(email, "faux");
    expect(await signIn(email, OLD)).toBe(429);
    await resetWith(await requestToken(email));
    expect(await signIn(email, NEW)).toBe(200);
  });

  it("3 e-mails par heure au plus pour une adresse", async () => {
    const { email } = await account();
    for (let i = 0; i < 5; i++) await requestToken(email);
    expect(mails).toHaveLength(3);
  });

  it("sans APP_URL ou sans clé : indisponible", async () => {
    const body = { email: `x.${stamp}@example.com` };
    vi.stubEnv("APP_URL", "");
    expect((await forgot(request("password/forgot", body))).status).toBe(503);
    vi.stubEnv("APP_URL", "https://classeur.example.com");
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await forgot(request("password/forgot", body))).status).toBe(503);
  });
});

describe("changement de mot de passe", () => {
  it("exige l'ancien, garde cette session et ferme les autres", async () => {
    const { id, email } = await account();
    const here = await createSession(id);
    const elsewhere = await createSession(id);
    const put = (current: string, token?: string) => change(request("password", { current, password: NEW }, { token, method: "PUT" }));
    expect((await put(OLD)).status).toBe(401);
    expect((await put("faux", here.token)).status).toBe(400);
    expect(await userFromSessionToken(elsewhere.token)).not.toBeNull();
    expect((await put(OLD, here.token)).status).toBe(200);
    expect(await userFromSessionToken(here.token)).not.toBeNull();
    expect(await userFromSessionToken(elsewhere.token)).toBeNull();
    expect(await signIn(email, NEW)).toBe(200);
  });
});
