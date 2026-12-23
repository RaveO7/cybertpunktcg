import { z } from "zod";
import { apiMessage as m } from "../app-error";
import { normalizeDisplayName, normalizeEmail, normalizeLoginPassword, normalizePassword } from "../auth";
import { normalized } from "./common";
import { CURRENCIES } from "../parse";

export const loginSchema = z.object({
  email: normalized(normalizeEmail, m("auth.invalidCredentials")),
  password: normalized(normalizeLoginPassword, m("auth.invalidCredentials")),
});

const newPassword = normalized(normalizePassword, m("auth.passwordTooShort", { min: 8 }));

export const registerSchema = z.object({
  email: normalized(normalizeEmail, m("auth.invalidEmail")),
  password: newPassword,
  displayName: z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (!value?.trim()) return null;
      const name = normalizeDisplayName(value);
      if (!name) {
        ctx.addIssue({ code: "custom", message: m("auth.displayNameLength", { min: 1, max: 40 }) });
        return z.NEVER;
      }
      return name;
    }),
  localUserId: z.string().trim().max(128).nullable().optional(),
});

export const forgotPasswordSchema = z.object({ email: normalized(normalizeEmail, m("auth.invalidEmail")) });

export const resetPasswordSchema = z.object({
  token: z.string({ error: m("auth.resetLinkInvalid") }).min(1, m("auth.resetLinkInvalid")).max(128, m("auth.resetLinkInvalid")),
  password: newPassword,
});

export const changePasswordSchema = z.object({
  current: normalized(normalizeLoginPassword, m("auth.wrongPassword")),
  password: newPassword,
});

/** Suppression du compte : confirmation explicite exigée dans le corps, jamais sur un simple appel. */
export const deleteAccountSchema = z.object({ confirm: z.literal(true) });

/** Monnaie d'affichage du compte : null revient au choix selon le pays. */
export const accountCurrencySchema = z.object({ currency: z.enum(CURRENCIES).nullable() });
