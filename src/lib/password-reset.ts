// Mot de passe oublié : lien à usage unique envoyé par e-mail.
import { randomBytes } from "node:crypto";
import type { Locale } from "@/i18n/config";
import { formatRoute } from "@/i18n/match";
import { translatorFor } from "@/i18n/server";
import { hashToken, loginFailureKey } from "@/lib/auth";
import { sendMail } from "@/lib/mail";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

export const RESET_MINUTES = 60;

/** Envoie un lien au compte de cette adresse, s'il existe ; le lien précédent ne vaut plus rien. */
export async function sendPasswordReset(email: string, locale: Locale) {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) return;
  const token = randomBytes(32).toString("base64url");
  const link = { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) };
  await prisma.passwordReset.upsert({ where: { userId: user.id }, create: { userId: user.id, ...link }, update: link });
  const t = await translatorFor(locale, "api");
  await sendMail({
    to: email,
    subject: t("mail.resetSubject"),
    // Jeton après le « # » : jamais envoyé au serveur, donc absent des journaux et des mesures d'audience.
    text: (appUrl) => t("mail.resetBody", { minutes: RESET_MINUTES, url: `${appUrl}${formatRoute("/connexion/mot-de-passe", locale)}#${token}` }),
  });
}

/**
 * Remplace le mot de passe et ferme toutes les sessions (celle d'un intrus comprise). Renvoie l'adresse du compte,
 * ou null si le lien est inconnu, expiré ou déjà utilisé.
 */
export async function resetPassword(token: string, password: string) {
  const passwordHash = await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    const reset = await tx.passwordReset.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: { select: { email: true } } } });
    if (!reset?.user.email || reset.expiresAt <= new Date()) return null;
    // Deux envois simultanés du même lien : un seul supprime la ligne et continue.
    const { count } = await tx.passwordReset.deleteMany({ where: { userId: reset.userId, tokenHash: reset.tokenHash } });
    if (count === 0) return null;
    await tx.user.update({ where: { id: reset.userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: reset.userId } });
    // Essais ratés avant la demande : sans cet effacement, le nouveau mot de passe serait refusé quelques minutes.
    await tx.rateLimit.deleteMany({ where: { key: loginFailureKey(reset.user.email) } });
    return reset.user.email;
  });
}

/** Purge les liens expirés (cron quotidien). */
export async function purgeExpiredPasswordResets() {
  await prisma.passwordReset.deleteMany({ where: { expiresAt: { lt: new Date() } } });
}
