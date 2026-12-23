import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// User.passwordHash contient « scrypt$sel$clé ». Les mots de passe ont un temps été stockés en clair : ceux qui
// restent sont acceptés, et hachés à la connexion ou par la tâche quotidienne (hashClearPasswords).

export const HASH_PREFIX = "scrypt$";
const KEY_LENGTH = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 } as const;

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("base64url");
  const key = await derive(password, salt);
  return `${HASH_PREFIX}${salt}$${key.toString("base64url")}`;
}

export function isHashed(stored: string) {
  return stored.startsWith(HASH_PREFIX);
}

function sameText(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function verifyPassword(password: string, stored: string) {
  if (!isHashed(stored)) return sameText(password, stored);
  const [, salt, encoded] = stored.split("$");
  if (!salt || !encoded) return false;
  const expected = Buffer.from(encoded, "base64url");
  const actual = await derive(password, salt);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(actual, expected);
}

/** Comparé quand l'adresse est inconnue : même calcul, donc même durée de réponse qu'un compte existant. */
export const DUMMY_PASSWORD_HASH = `${HASH_PREFIX}inconnu$${Buffer.alloc(KEY_LENGTH).toString("base64url")}`;
