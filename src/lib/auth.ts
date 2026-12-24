import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { NextResponse } from "next/server";
import { reportError } from "@/lib/monitoring";
import { prisma } from "@/lib/prisma";
import { DUMMY_PASSWORD_HASH, HASH_PREFIX, hashPassword, isHashed, verifyPassword } from "@/lib/password";
import { isCurrency, type CurrencyCode } from "@/lib/parse";
import type { AuthUser } from "@/lib/types";

import { SESSION_COOKIE } from "@/lib/session-cookie";

export { SESSION_COOKIE };

/** 400 jours : plafond courant des navigateurs. Prolongé à l'ouverture (au plus une fois par jour). */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 400;
/** Intervalle minimal entre deux prolongations d'une même session. */
export const SESSION_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;
type AccountUser = {
  id: string;
  email: string | null;
  displayName: string;
  passwordHash: string | null;
  role: string;
  currency: string | null;
};

export function toPublicUser(user: {
  id: string;
  email: string | null;
  displayName: string;
  role: string;
  currency: string | null;
}): AuthUser {
  return {
    id: user.id,
    email: user.email ?? "",
    displayName: user.displayName,
    isAdmin: user.role === "admin",
    currency: isCurrency(user.currency) ? user.currency : null,
  };
}

export function normalizeEmail(value: unknown) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function normalizePassword(value: unknown) {
  if (typeof value !== "string") return null;
  if (value.length < 8 || value.length > 128) return null;
  return value;
}

// Connexion : pas de longueur minimale, le hash décide (seule l'inscription impose 8 caractères).
export function normalizeLoginPassword(value: unknown) {
  if (typeof value !== "string") return null;
  if (value.length < 1 || value.length > 128) return null;
  return value;
}

export function normalizeDisplayName(value: unknown) {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 40) return null;
  return name;
}

/** Empreinte d'un jeton secret (session, lien de réinitialisation) : seule elle est stockée. */
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function readSessionToken(request: Request) {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    if (trimmed.slice(0, separator) !== SESSION_COOKIE) continue;
    try {
      return decodeURIComponent(trimmed.slice(separator + 1));
    } catch {
      return null;
    }
  }
  return null;
}

export function cookieSecure(request: Request) {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.startsWith("https:");
  if (process.env.TRUST_PROXY === "1") {
    const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    if (forwarded) return forwarded === "https";
  }
  return new URL(request.url).protocol === "https:";
}

function sessionCookie(request: Request, token: string, expiresAt: Date, maxAge: number) {
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: cookieSecure(request),
    path: "/",
    maxAge,
    expires: expiresAt,
    priority: "high" as const,
  };
}

export function applySessionCookie(response: NextResponse, request: Request, token: string, expiresAt: Date) {
  response.cookies.set(sessionCookie(request, token, expiresAt, SESSION_MAX_AGE_SECONDS));
}

export function clearSessionCookie(response: NextResponse, request: Request) {
  response.cookies.set(sessionCookie(request, "", new Date(0), 0));
}

/** Supprime une session invalide ; l'échec ne bloque pas la requête (la session sera retentée) mais est signalé. */
async function dropSession(id: string) {
  await prisma.session.delete({ where: { id } }).catch((error) => reportError("auth-session-cleanup", error));
}

async function findAccount(token: string) {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await dropSession(session.id);
    return null;
  }
  // Compte = e-mail + (mot de passe ou identité OAuth). Les anonymes n'ont ni l'un ni l'autre.
  if (!session.user.email) {
    await dropSession(session.id);
    return null;
  }
  if (session.user.passwordHash) return session;
  const oauth = await prisma.oAuthAccount.findFirst({
    where: { userId: session.user.id },
    select: { id: true },
  });
  if (!oauth) {
    await dropSession(session.id);
    return null;
  }
  return session;
}

export async function userFromRequest(request: Request) {
  const token = readSessionToken(request);
  return token ? userFromSessionToken(token) : null;
}

/** Compte d'une session lue hors d'une route API (cookie d'un composant serveur). */
export async function userFromSessionToken(token: string) {
  const session = await findAccount(token);
  return session?.user ?? null;
}

export async function refreshSession(request: Request) {
  const token = readSessionToken(request);
  if (!token) return null;
  const session = await findAccount(token);
  if (!session) return null;
  // Prolongée au plus une fois par jour : les autres ouvertures de l'app s'épargnent une écriture en base.
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  if (expiresAt.getTime() - session.expiresAt.getTime() < SESSION_REFRESH_INTERVAL_MS) {
    return { user: session.user, token, expiresAt: session.expiresAt };
  }
  // Session révoquée entre la lecture et la prolongation (déconnexion dans un autre onglet…) :
  // refusée comme une session absente, sans erreur.
  const { count } = await prisma.session.updateMany({ where: { id: session.id }, data: { expiresAt } });
  if (count === 0) return null;
  return { user: session.user, token, expiresAt };
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  await prisma.session.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
  await prisma.session.create({
    data: { userId, tokenHash: hashToken(token), expiresAt },
  });
  return { token, expiresAt };
}

export async function revokeSession(request: Request) {
  const token = readSessionToken(request);
  if (!token) return;
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

/**
 * Suppression définitive d'un compte : sessions, identités OAuth, collection, souhaits, decks, partage,
 * boutiques et rôles d'organisateur partent en cascade ; les inscriptions aux tournois restent, sans compte.
 */
export async function deleteAccount(userId: string) {
  await prisma.user.deleteMany({ where: { id: userId } });
}

/** Monnaie d'affichage choisie sur le compte (null = selon le pays). */
export async function setAccountCurrency(userId: string, currency: CurrencyCode | null): Promise<AuthUser> {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { currency },
    select: { id: true, email: true, displayName: true, role: true, currency: true },
  });
  return toPublicUser(user);
}

export async function registerAccount(input: {
  email: string;
  password: string;
  displayName: string | null;
  localUserId?: string | null;
}): Promise<AccountUser> {
  void input.localUserId;
  const passwordHash = await hashPassword(input.password);
  try {
    const result = await prisma.$transaction(async (tx) => {
      const taken = await tx.user.findUnique({ where: { email: input.email } });
      if (taken) return null;
      return tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          displayName: input.displayName ?? "Ma collection",
        },
      });
    });
    if (!result) throw new Error("EMAIL_TAKEN");
    return result;
  } catch (error) {
    if (error instanceof Error && error.message === "EMAIL_TAKEN") throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new Error("EMAIL_TAKEN");
    }
    throw error;
  }
}

/** Compteur des échecs de connexion d'une adresse, sans l'écrire en clair. */
export function loginFailureKey(email: string) {
  return `login-fail:${hashToken(email).slice(0, 32)}`;
}

/** Change le mot de passe et ferme les autres sessions du compte ; faux si le mot de passe actuel est incorrect. */
export async function changePassword(request: Request, userId: string, current: string, next: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
  if (!user.passwordHash || !(await verifyPassword(current, user.passwordHash))) return false;
  const passwordHash = await hashPassword(next);
  const token = readSessionToken(request);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.session.deleteMany({ where: { userId, ...(token ? { NOT: { tokenHash: hashToken(token) } } : {}) } }),
    prisma.passwordReset.deleteMany({ where: { userId } }),
  ]);
  return true;
}

/** Hache les mots de passe encore en clair, y compris ceux de comptes qui ne se connectent plus (cron quotidien). */
export async function hashClearPasswords() {
  const users = await prisma.user.findMany({
    where: { AND: [{ passwordHash: { not: null } }, { NOT: { passwordHash: { startsWith: HASH_PREFIX } } }] },
    select: { id: true, passwordHash: true },
    // Environ 50 ms par compte : borné pour tenir dans la durée du cron, la suite le lendemain.
    take: 200,
  });
  for (const { id, passwordHash } of users) {
    if (passwordHash === null) continue;
    // Seulement si le mot de passe n'a pas changé entre-temps.
    await prisma.user.updateMany({ where: { id, passwordHash }, data: { passwordHash: await hashPassword(passwordHash) } });
  }
}

export async function authenticate(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  const stored = user?.passwordHash;
  const ok = await verifyPassword(password, stored ?? DUMMY_PASSWORD_HASH);
  if (!user?.passwordHash || !user.email || !ok) return null;
  // Ancien mot de passe en clair : haché à la première connexion.
  if (!isHashed(user.passwordHash)) {
    const passwordHash = await hashPassword(password);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    return { ...user, passwordHash };
  }
  return user;
}
