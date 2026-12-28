import { createHmac, createPrivateKey, randomBytes, sign, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { NextResponse } from "next/server";
import { z } from "zod";
import type { Locale } from "@/i18n/config";
import { formatRoute } from "@/i18n/match";
import { cookieSecure, normalizeDisplayName, normalizeEmail } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const OAUTH_PROVIDERS = ["google", "apple"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

const USER_ID = /^[a-zA-Z0-9_-]{8,64}$/;

// Champ optionnel dont un type inattendu est ignoré (traité comme absent) plutôt que de faire échouer la connexion.
const lenient = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);

const stateSchema = z.object({
  p: z.string(),
  l: lenient(z.string().nullable()),
  u: lenient(z.string().nullable()),
  e: z.number(),
});

const googleTokenSchema = z.object({ access_token: z.string().min(1) });

const googleProfileSchema = z.object({
  sub: z.string().min(1),
  email: lenient(z.string()),
  email_verified: lenient(z.boolean()),
  name: lenient(z.string()),
});

const appleTokenSchema = z.object({ id_token: z.string().min(1) });

const appleClaimsSchema = z.object({
  sub: z.string(),
  iss: lenient(z.string()),
  aud: lenient(z.union([z.string(), z.array(z.string())])),
  exp: lenient(z.number()),
  email: lenient(z.string()),
  email_verified: lenient(z.union([z.string(), z.boolean()])),
});

const appleUserSchema = z.object({
  name: z.object({ firstName: lenient(z.string()), lastName: lenient(z.string()) }).optional(),
});

type OAuthProfile = {
  provider: OAuthProvider;
  providerUserId: string;
  email: string | null;
  displayName: string | null;
};

export type VerifiedOAuthState = {
  provider: OAuthProvider;
  localUserId: string | null;
  /** Compte connecté qui lie cette identité ; null : simple connexion. */
  linkUserId: string | null;
};

export function isOAuthProvider(value: string): value is OAuthProvider {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

export function oauthConfigured(provider: OAuthProvider) {
  if (provider === "google") {
    return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
  }
  return Boolean(
    process.env.APPLE_CLIENT_ID?.trim() &&
      process.env.APPLE_TEAM_ID?.trim() &&
      process.env.APPLE_KEY_ID?.trim() &&
      process.env.APPLE_PRIVATE_KEY?.trim(),
  );
}

export function listConfiguredOAuthProviders() {
  return OAUTH_PROVIDERS.filter(oauthConfigured);
}

export function appOrigin(request: Request) {
  const configured = process.env.APP_URL?.trim().replace(/\/$/, "");
  if (configured) return configured;
  if (process.env.TRUST_PROXY === "1") {
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    if (forwardedHost) {
      return `${forwardedProto === "http" ? "http" : "https"}://${forwardedHost}`;
    }
  }
  return new URL(request.url).origin;
}

function stateSecret() {
  const secret =
    process.env.OAUTH_STATE_SECRET?.trim() ||
    process.env.GOOGLE_CLIENT_SECRET?.trim() ||
    process.env.APPLE_CLIENT_ID?.trim() ||
    "";
  if (!secret || secret.length < 16) {
    throw new Error("OAUTH_STATE_SECRET_MISSING");
  }
  return secret;
}

function signStateBody(body: string) {
  return createHmac("sha256", stateSecret()).update(body).digest("base64url");
}

/** State OAuth signé (pas de cookie) : compatible avec le form_post Apple cross-site. */
export function createOAuthState(provider: OAuthProvider, localUserId: string | null, linkUserId: string | null = null) {
  const payload = {
    n: randomBytes(16).toString("base64url"),
    p: provider,
    l: localUserId && USER_ID.test(localUserId) ? localUserId : null,
    u: linkUserId,
    e: Date.now() + 10 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${signStateBody(body)}`;
}

export function verifyOAuthState(raw: string | null, expectedProvider: OAuthProvider): VerifiedOAuthState | null {
  if (!raw) return null;
  const separator = raw.lastIndexOf(".");
  if (separator <= 0) return null;
  const body = raw.slice(0, separator);
  const signature = raw.slice(separator + 1);
  let expected: string;
  try {
    expected = signStateBody(body);
  } catch {
    return null;
  }
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const parsed = stateSchema.safeParse(JSON.parse(Buffer.from(body, "base64url").toString("utf8")));
    if (!parsed.success) return null;
    const { p, l, u, e } = parsed.data;
    if (!isOAuthProvider(p) || p !== expectedProvider) return null;
    if (e <= Date.now()) return null;
    return {
      provider: p,
      localUserId: typeof l === "string" && USER_ID.test(l) ? l : null,
      linkUserId: u ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Le state signé est aussi posé dans un cookie du navigateur qui démarre la connexion.
 * Le callback exige le même state dans ce cookie, puis l'efface : un lien de callback
 * (code + state) envoyé à quelqu'un d'autre ou rejoué est refusé (« login CSRF »).
 */
export const OAUTH_STATE_COOKIE = "cptcg_oauth_state";

function oauthStateCookie(request: Request, value: string, maxAge: number) {
  const secure = cookieSecure(request);
  return {
    name: OAUTH_STATE_COOKIE,
    value,
    httpOnly: true,
    secure,
    // Apple renvoie le state en form_post cross-site : SameSite=None (donc Secure) en HTTPS.
    sameSite: secure ? ("none" as const) : ("lax" as const),
    path: "/api/auth/oauth",
    maxAge,
  };
}

export function applyOAuthStateCookie(response: NextResponse, request: Request, state: string) {
  response.cookies.set(oauthStateCookie(request, state, 10 * 60));
}

export function clearOAuthStateCookie(response: NextResponse, request: Request) {
  response.cookies.set(oauthStateCookie(request, "", 0));
}

/** Le state reçu est-il celui posé dans ce navigateur au démarrage ? */
export function oauthStateMatchesBrowser(request: Request, state: string) {
  const cookie = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${OAUTH_STATE_COOKIE}=`));
  if (!cookie) return false;
  let stored: string;
  try {
    stored = decodeURIComponent(cookie.slice(OAUTH_STATE_COOKIE.length + 1));
  } catch {
    return false;
  }
  const left = Buffer.from(stored);
  const right = Buffer.from(state);
  return left.length === right.length && timingSafeEqual(left, right);
}

function callbackUrl(origin: string, provider: OAuthProvider) {
  return `${origin}/api/auth/oauth/${provider}/callback`;
}

function base64urlJson(value: unknown) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function applePrivateKey() {
  const raw = process.env.APPLE_PRIVATE_KEY?.trim() ?? "";
  const pem = raw.includes("BEGIN") ? raw.replace(/\\n/g, "\n") : raw;
  return createPrivateKey(pem);
}

function appleClientSecret() {
  const clientId = process.env.APPLE_CLIENT_ID!.trim();
  const teamId = process.env.APPLE_TEAM_ID!.trim();
  const keyId = process.env.APPLE_KEY_ID!.trim();
  const now = Math.floor(Date.now() / 1000);
  const header = base64urlJson({ alg: "ES256", kid: keyId });
  const payload = base64urlJson({
    iss: teamId,
    iat: now,
    exp: now + 60 * 20,
    aud: "https://appleid.apple.com",
    sub: clientId,
  });
  const data = `${header}.${payload}`;
  const signature = sign("sha256", Buffer.from(data), {
    key: applePrivateKey(),
    dsaEncoding: "ieee-p1363",
  });
  return `${data}.${signature.toString("base64url")}`;
}

function decodeJwtPayload(token: string) {
  const parts = token.split(".");
  if (parts.length < 2) return null;
  try {
    return appleClaimsSchema.parse(JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")));
  } catch {
    // JWT illisible ou sans `sub` : l'appelant traite null comme un profil invalide.
    return null;
  }
}

export function buildAuthorizationUrl(provider: OAuthProvider, request: Request, state: string) {
  const origin = appOrigin(request);
  const redirectUri = callbackUrl(origin, provider);
  if (provider === "google") {
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!.trim());
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    url.searchParams.set("prompt", "select_account");
    return url;
  }
  const url = new URL("https://appleid.apple.com/auth/authorize");
  url.searchParams.set("client_id", process.env.APPLE_CLIENT_ID!.trim());
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("response_mode", "form_post");
  url.searchParams.set("scope", "name email");
  url.searchParams.set("state", state);
  return url;
}

async function exchangeGoogle(code: string, request: Request): Promise<OAuthProfile> {
  const origin = appOrigin(request);
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: callbackUrl(origin, "google"),
      grant_type: "authorization_code",
    }),
  });
  if (!tokenResponse.ok) throw new Error("OAUTH_TOKEN");
  const tokenJson = googleTokenSchema.safeParse(await tokenResponse.json());
  if (!tokenJson.success) throw new Error("OAUTH_TOKEN");

  const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${tokenJson.data.access_token}` },
  });
  if (!profileResponse.ok) throw new Error("OAUTH_PROFILE");
  const parsedProfile = googleProfileSchema.safeParse(await profileResponse.json());
  if (!parsedProfile.success) throw new Error("OAUTH_PROFILE");
  const profile = parsedProfile.data;
  const email = profile.email_verified === false ? null : normalizeEmail(profile.email ?? null);
  return {
    provider: "google",
    providerUserId: profile.sub,
    email,
    displayName: normalizeDisplayName(profile.name ?? null),
  };
}

async function exchangeApple(code: string, request: Request, rawUser: string | null): Promise<OAuthProfile> {
  const origin = appOrigin(request);
  const tokenResponse = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.APPLE_CLIENT_ID!.trim(),
      client_secret: appleClientSecret(),
      redirect_uri: callbackUrl(origin, "apple"),
      grant_type: "authorization_code",
    }),
  });
  if (!tokenResponse.ok) throw new Error("OAUTH_TOKEN");
  const tokenJson = appleTokenSchema.safeParse(await tokenResponse.json());
  if (!tokenJson.success) throw new Error("OAUTH_TOKEN");
  const claims = decodeJwtPayload(tokenJson.data.id_token);
  if (!claims) throw new Error("OAUTH_PROFILE");
  const clientId = process.env.APPLE_CLIENT_ID!.trim();
  if (claims.iss !== "https://appleid.apple.com") throw new Error("OAUTH_PROFILE");
  const aud = claims.aud;
  const audOk = aud === clientId || (Array.isArray(aud) && aud.includes(clientId));
  if (!audOk) throw new Error("OAUTH_PROFILE");
  if (typeof claims.exp === "number" && claims.exp * 1000 <= Date.now()) throw new Error("OAUTH_PROFILE");

  let displayName: string | null = null;
  if (rawUser) {
    try {
      const parsed = appleUserSchema.parse(JSON.parse(rawUser));
      const full = [parsed.name?.firstName, parsed.name?.lastName].filter(Boolean).join(" ");
      displayName = normalizeDisplayName(full || null);
    } catch {
      // Le nom n'est transmis qu'à la première connexion et reste facultatif : on continue sans.
      displayName = null;
    }
  }

  const email =
    claims.email_verified === "false" || claims.email_verified === false
      ? null
      : normalizeEmail(claims.email ?? null);

  return {
    provider: "apple",
    providerUserId: claims.sub,
    email,
    displayName,
  };
}

export async function exchangeOAuthCode(
  provider: OAuthProvider,
  code: string,
  request: Request,
  appleUserJson: string | null = null,
) {
  if (provider === "google") return exchangeGoogle(code, request);
  return exchangeApple(code, request, appleUserJson);
}

export async function loginWithOAuth(profile: OAuthProfile, localUserId: string | null) {
  void localUserId;
  const existingLink = await prisma.oAuthAccount.findUnique({
    where: {
      provider_providerUserId: {
        provider: profile.provider,
        providerUserId: profile.providerUserId,
      },
    },
    include: { user: true },
  });
  if (existingLink) {
    if (profile.email && !existingLink.user.email) {
      try {
        await prisma.user.update({
          where: { id: existingLink.user.id },
          data: { email: profile.email },
        });
        existingLink.user.email = profile.email;
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
      }
    }
    return existingLink.user;
  }

  if (!profile.email) {
    throw new Error("OAUTH_EMAIL_REQUIRED");
  }

  const byEmail = await prisma.user.findUnique({ where: { email: profile.email } });
  if (byEmail) {
    // Pas de liaison silencieuse : un compte password pré-enregistré avec le même e-mail
    // ne doit pas être pris via OAuth sans preuve (prise de contrôle).
    throw new Error("ACCOUNT_EXISTS");
  }

  const displayName = profile.displayName ?? "Ma collection";

  try {
    return await prisma.user.create({
      data: {
        email: profile.email,
        displayName,
        oauthAccounts: {
          create: {
            provider: profile.provider,
            providerUserId: profile.providerUserId,
          },
        },
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new Error("EMAIL_TAKEN");
    }
    throw error;
  }
}

/**
 * Lie une identité Google ou Apple au compte connecté. L'adresse e-mail du fournisseur peut être différente :
 * la preuve est la session ouverte au départ (state signé), pas l'adresse. Faux si un autre compte l'utilise déjà.
 */
export async function linkOAuthAccount(profile: OAuthProfile, userId: string) {
  const identity = { provider: profile.provider, providerUserId: profile.providerUserId };
  const link = await prisma.oAuthAccount.upsert({
    where: { provider_providerUserId: identity },
    create: { ...identity, userId },
    update: {},
  });
  return link.userId === userId;
}

/** Moyens de connexion d'un compte, avec les seuls fournisseurs configurés. */
export async function accountAccess(user: { id: string; passwordHash: string | null }) {
  const links = await prisma.oAuthAccount.findMany({ where: { userId: user.id }, select: { provider: true } });
  return {
    hasPassword: user.passwordHash !== null,
    providers: listConfiguredOAuthProviders().map((provider) => ({ provider, linked: links.some((link) => link.provider === provider) })),
  };
}

/** Causes d'échec transmises à la page de connexion, qui affiche le message dans sa langue. */
export const OAUTH_ERROR_CODES = [
  "unknownProvider",
  "notConfigured",
  "cancelled",
  "invalidResponse",
  "expired",
  "emailRequired",
  "accountExists",
  "alreadyLinked",
  "failed",
] as const;

export type OAuthErrorCode = (typeof OAUTH_ERROR_CODES)[number];

/**
 * Échec : retour à la page de connexion dans la langue du visiteur (l'accueil des visiteurs est la page de
 * présentation), ou aux paramètres pour une liaison.
 */
export function oauthErrorRedirect(origin: string, code: OAuthErrorCode, locale: Locale, linking = false) {
  const url = new URL(linking ? formatRoute("/parametres/[section]", locale, { section: "compte" }) : formatRoute("/connexion", locale), origin);
  url.searchParams.set("authError", code);
  return url;
}
