"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { MessageKey } from "@/i18n/translator";
import { api, type Parsed } from "@/lib/client/api";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";

type Access = Parsed<"accountAccessSchema">;
type Provider = Access["providers"][number]["provider"];

const PROVIDER_NAMES: Record<Provider, string> = { google: "Google", apple: "Apple" };
const fieldClass = "mt-1 h-12 w-full border border-line-field bg-background px-3 text-base outline-none focus:border-cyan";

/** Connexion au compte : changement du mot de passe, liaison de Google ou d'Apple. */
export function AccountAccessSection() {
  const t = useTranslations();
  const message = useApiErrorMessage();
  const [access, setAccess] = useState<Access | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);

  useEffect(() => {
    // Échec d'une liaison, transmis par l'URL au retour du fournisseur.
    const url = new URL(window.location.href);
    const code = url.searchParams.get("authError");
    if (code) {
      const key = `auth.oauthErrors.${code}` as MessageKey;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lisible seulement dans le navigateur
      setLinkError(t.has(key) ? t(key) : t("settings.security.linkFailed"));
      url.searchParams.delete("authError");
      window.history.replaceState(window.history.state, "", url);
    }
    const controller = new AbortController();
    api("/api/auth/account", { schema: "accountAccessSchema", signal: controller.signal })
      .then(setAccess)
      // Hors ligne ou page quittée : la section reste masquée, le reste des paramètres fonctionne sans elle.
      .catch(() => undefined);
    return () => controller.abort();
  }, [t]);

  async function link(provider: Provider) {
    setLinking(true);
    setLinkError(null);
    try {
      const { url } = await api(`/api/auth/oauth/${provider}`, { method: "POST", schema: "oauthLinkSchema" });
      window.location.assign(url);
    } catch (error) {
      setLinkError(message(error, t("settings.security.linkFailed")));
      setLinking(false);
    }
  }

  if (!access || (!access.hasPassword && access.providers.length === 0)) return null;
  return (
    <section className="mt-8 border-t border-line pt-6">
      <h2 className="text-xs uppercase tracking-[0.14em] text-muted">{t("settings.security.title")}</h2>
      {access.hasPassword ? <ChangePasswordForm /> : null}
      {access.providers.map(({ provider, linked }) =>
        linked ? (
          <p key={provider} className="mt-4 text-sm text-muted">
            {t("settings.security.linked", { provider: PROVIDER_NAMES[provider] })}
          </p>
        ) : (
          <button
            key={provider}
            type="button"
            disabled={linking}
            onClick={() => void link(provider)}
            className="mt-4 h-12 w-full border border-line text-sm hover:border-cyan hover:text-cyan disabled:opacity-60"
          >
            {t("settings.security.link", { provider: PROVIDER_NAMES[provider] })}
          </button>
        ),
      )}
      {linkError ? (
        <p className="mt-3 text-sm text-danger" role="alert">
          {linkError}
        </p>
      ) : null}
    </section>
  );
}

type FormStatus = { step: "idle" } | { step: "saving" } | { step: "saved" } | { step: "failed"; message: string };

function ChangePasswordForm() {
  const t = useTranslations("settings.security");
  const message = useApiErrorMessage();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [status, setStatus] = useState<FormStatus>({ step: "idle" });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStatus({ step: "saving" });
    try {
      await api("/api/auth/password", { method: "PUT", body: { current, password: next } });
      setCurrent("");
      setNext("");
      setStatus({ step: "saved" });
    } catch (error) {
      setStatus({ step: "failed", message: message(error, t("changeFailed")) });
    }
  }

  return (
    <form className="mt-4 flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
      <label className="block text-sm">
        {t("current")}
        <input
          className={fieldClass}
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
        />
      </label>
      <label className="block text-sm">
        {t("next")}
        <input
          className={fieldClass}
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          value={next}
          onChange={(event) => setNext(event.target.value)}
        />
      </label>
      <button
        type="submit"
        disabled={status.step === "saving"}
        className="h-12 w-full border border-cyan text-sm text-cyan hover:bg-cyan/10 disabled:opacity-60"
      >
        {t("change")}
      </button>
      {status.step === "saved" ? (
        <p role="status" className="text-sm text-cyan">
          {t("changed")}
        </p>
      ) : null}
      {status.step === "failed" ? (
        <p role="alert" className="text-sm text-danger">
          {status.message}
        </p>
      ) : null}
    </form>
  );
}
