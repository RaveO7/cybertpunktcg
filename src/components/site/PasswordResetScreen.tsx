"use client";

import { useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { getPathname, Link, useRouter } from "@/i18n/navigation";
import { api } from "@/lib/client/api";
import { useApiErrorMessage } from "@/lib/client/use-api-error-message";

const fieldClass = "h-12 w-full border border-line-field bg-background px-3 text-base outline-none focus:border-cyan";
const submitClass = "mt-1 h-12 bg-yellow text-sm font-semibold text-black disabled:opacity-60";

function subscribeHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

/** Mot de passe oublié : demande du lien, ou choix du nouveau mot de passe quand la page est ouverte par ce lien. */
export function PasswordResetScreen() {
  const t = useTranslations("auth");
  const token = useSyncExternalStore(subscribeHash, () => window.location.hash.slice(1), () => "");
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4.5rem)] w-full max-w-md flex-col justify-center px-4 py-8">
      <p className="font-mono text-xs tracking-[0.18em] text-cyan">{t("eyebrow")}</p>
      <h1 className="mt-1 text-3xl text-yellow">{t("reset.title")}</h1>
      {token ? <ChoosePassword token={token} /> : <RequestLink />}
      <Link href="/connexion" className="mt-6 self-start py-2 text-sm text-cyan underline">
        {t("reset.back")}
      </Link>
    </div>
  );
}

function RequestLink() {
  const t = useTranslations("auth");
  const message = useApiErrorMessage();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "pending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setStatus("pending");
    setError(null);
    try {
      await api("/api/auth/password/forgot", { body: { email } });
      setStatus("sent");
    } catch (caught) {
      setError(message(caught, t("reset.failed")));
      setStatus("idle");
    }
  }

  if (status === "sent") {
    return (
      <p role="status" className="mt-4 text-sm text-foreground">
        {t("reset.sent")}
      </p>
    );
  }
  return (
    <form className="mt-2 flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
      <p className="text-sm text-muted">{t("reset.requestHint")}</p>
      <label className="flex flex-col gap-1 text-sm">
        {t("email")}
        <input
          className={fieldClass}
          type="email"
          name="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={status === "pending"} className={submitClass}>
        {status === "pending" ? t("reset.pending") : t("reset.send")}
      </button>
    </form>
  );
}

function ChoosePassword({ token }: { token: string }) {
  const t = useTranslations("auth");
  const message = useApiErrorMessage();
  const router = useRouter();
  const locale = useLocale();
  const { login } = useCollection();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    let email: string;
    try {
      ({ email } = await api("/api/auth/password/reset", { body: { token, password }, schema: "passwordResetSchema" }));
    } catch (caught) {
      setError(message(caught, t("reset.failed")));
      setPending(false);
      return;
    }
    try {
      await login(email, password);
      // Page rechargée : le routeur garde l'accueil des visiteurs, préchargé avant la connexion.
      window.location.replace(getPathname({ href: "/", locale }));
    } catch {
      // Mot de passe déjà changé, seule la connexion a échoué : l'écran de connexion prend le relais.
      router.replace("/connexion");
    }
  }

  return (
    <form className="mt-2 flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
      <p className="text-sm text-muted">{t("reset.chooseHint")}</p>
      <label className="flex flex-col gap-1 text-sm">
        {t("reset.newPassword")}
        <input
          className={fieldClass}
          type="password"
          name="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <p className="text-xs text-muted">{t("passwordHint")}</p>
      {error ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm text-danger">
          <p>{error}</p>
          <a href="#" className="py-2 text-cyan underline">
            {t("reset.newLink")}
          </a>
        </div>
      ) : null}
      <button type="submit" disabled={pending} className={submitClass}>
        {pending ? t("reset.pending") : t("reset.save")}
      </button>
    </form>
  );
}
