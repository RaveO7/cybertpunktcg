import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { afterAll, beforeAll, describe, it, vi } from "vitest";
import {
  authenticate,
  createSession,
  hashClearPasswords,
  refreshSession,
  registerAccount,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
} from "../../src/lib/auth";
import { hashPassword, verifyPassword } from "../../src/lib/password";
import { prisma } from "../../src/lib/prisma";

const stamp = Date.now().toString(36);
const email = `auth-${stamp}@example.com`;
const password = "motdepasse";
const createdUserIds: string[] = [];

function legacyHash(secret: string) {
  const salt = randomBytes(16).toString("base64url");
  return `scrypt$${salt}$${scryptSync(secret, salt, 64, { N: 16384, r: 8, p: 1 }).toString("base64url")}`;
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await prisma.$disconnect();
});

describe("mots de passe", () => {
  it("ne stocke pas le mot de passe et le vérifie", async () => {
    const roundtrip = await hashPassword(password);
    assert.ok(!roundtrip.includes(password), "password stored in clear");
    assert.ok(await verifyPassword(password, roundtrip));
    assert.equal(await verifyPassword("autre-mot", roundtrip), false, "password mismatch accepted");
  });

  it("accepte encore les anciens hachages scrypt", async () => {
    const legacy = legacyHash(password);
    assert.ok(await verifyPassword(password, legacy), "legacy scrypt hash rejected");
    assert.equal(await verifyPassword("autre-mot", legacy), false, "legacy mismatch accepted");
  });
});

describe("inscription et connexion", () => {
  let localId: string;
  let accountId: string;

  beforeAll(async () => {
    const local = await prisma.user.create({ data: { displayName: "Collection locale" } });
    createdUserIds.push(local.id);
    localId = local.id;
  });

  it("crée un compte sans réclamer l'utilisateur orphelin", async () => {
    const claimed = await registerAccount({ email, password, displayName: "Compte", localUserId: localId });
    createdUserIds.push(claimed.id);
    accountId = claimed.id;
    assert.notEqual(claimed.id, localId, "orphan must not be claimed on register");
    assert.equal(claimed.email, email);
    assert.equal(claimed.displayName, "Compte");
    assert.ok(await prisma.user.findUnique({ where: { id: localId } }), "orphan user deleted unexpectedly");
  });

  it("refuse un e-mail déjà pris", async () => {
    const duplicate = await registerAccount({ email, password, displayName: null, localUserId: null }).then(
      () => "created",
      (error: unknown) => (error instanceof Error ? error.message : "error"),
    );
    assert.equal(duplicate, "EMAIL_TAKEN");
  });

  it("authentifie seulement le bon mot de passe", async () => {
    assert.equal((await authenticate(email, password))?.id, accountId);
    assert.equal(await authenticate(email, "mauvaisxx"), null, "bad password accepted");
    assert.equal(await authenticate(`absent-${stamp}@example.com`, password), null, "unknown accepted");
  });

  const storedPassword = async () => (await prisma.user.findUniqueOrThrow({ where: { id: accountId } })).passwordHash;

  it("garde un ancien hachage à la connexion", async () => {
    const legacy = legacyHash(password);
    await prisma.user.update({ where: { id: accountId }, data: { passwordHash: legacy } });
    assert.equal((await authenticate(email, password))?.id, accountId, "legacy login");
    assert.equal(await storedPassword(), legacy);
  });

  it("hache un ancien mot de passe en clair à la connexion", async () => {
    await prisma.user.update({ where: { id: accountId }, data: { passwordHash: password } });
    assert.equal(await authenticate(email, "mauvaisxx"), null);
    assert.equal(await storedPassword(), password, "un mauvais mot de passe ne change rien");
    assert.equal((await authenticate(email, password))?.id, accountId);
    assert.match((await storedPassword()) ?? "", /^scrypt\$/);
    assert.equal((await authenticate(email, password))?.id, accountId, "connexion suivante");
  });

  it("tâche quotidienne : hache les mots de passe en clair, laisse les autres comptes intacts", async () => {
    const hashed = legacyHash("autre");
    const other = await prisma.user.create({ data: { displayName: "Haché", passwordHash: hashed } });
    createdUserIds.push(other.id);
    await prisma.user.update({ where: { id: accountId }, data: { passwordHash: password } });
    await hashClearPasswords();
    assert.match((await storedPassword()) ?? "", /^scrypt\$/);
    assert.equal((await authenticate(email, password))?.id, accountId);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).passwordHash, hashed);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: localId } })).passwordHash, null);
  });
});

describe("prolongation de session", () => {
  it("refuse sans erreur une session révoquée pendant sa prolongation", async () => {
    const user = await registerAccount({ email: `auth-race-${stamp}@example.com`, password, displayName: null });
    createdUserIds.push(user.id);
    const { token } = await createSession(user.id);
    // Session ouverte il y a plus d'un jour : sa prolongation est due.
    await prisma.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() + (SESSION_MAX_AGE_SECONDS - 2 * 24 * 60 * 60) * 1000) },
    });
    const request = new Request("http://localhost/api/auth/session", {
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
    });

    // Révocation (déconnexion dans un autre onglet) juste après la lecture de la session.
    const findUnique = prisma.session.findUnique.bind(prisma.session);
    const spy = vi.spyOn(prisma.session, "findUnique").mockImplementationOnce((async (args: Parameters<typeof findUnique>[0]) => {
      const found = await findUnique(args);
      await prisma.session.deleteMany({ where: { userId: user.id } });
      return found;
    }) as unknown as typeof prisma.session.findUnique);
    try {
      assert.equal(await refreshSession(request), null, "revoked session must be refused");
    } finally {
      spy.mockRestore();
    }
    assert.equal(await prisma.session.count({ where: { userId: user.id } }), 0);
  });

  it("prolonge une session ancienne d'un jour, pas une session récente", async () => {
    const user = await registerAccount({ email: `auth-refresh-${stamp}@example.com`, password, displayName: null });
    createdUserIds.push(user.id);
    const { token, expiresAt } = await createSession(user.id);
    const request = new Request("http://localhost/api/auth/session", {
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
    });

    const fresh = await refreshSession(request);
    assert.equal(fresh?.expiresAt.getTime(), expiresAt.getTime(), "recent session rewritten");

    const old = new Date(Date.now() + (SESSION_MAX_AGE_SECONDS - 2 * 24 * 60 * 60) * 1000);
    await prisma.session.updateMany({ where: { userId: user.id }, data: { expiresAt: old } });
    const refreshed = await refreshSession(request);
    assert.ok(refreshed && refreshed.expiresAt.getTime() > old.getTime(), "old session not extended");
    const stored = await prisma.session.findFirst({ where: { userId: user.id } });
    assert.equal(stored?.expiresAt.getTime(), refreshed.expiresAt.getTime());
  });
});
