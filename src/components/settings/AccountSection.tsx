"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { AccountAccessSection } from "./AccountAccessSection";
import { DeleteAccountSection } from "./DeleteAccountSection";

/** Identité du compte, connexion, déconnexion et suppression. */
export function AccountSection() {
  const { user, logout, pendingCount } = useCollection();
  const t = useTranslations();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onLogout() {
    // Modifications faites hors ligne pas encore envoyées : perdues à la déconnexion.
    if (pendingCount > 0 && !window.confirm(t("offline.sync.logoutConfirm", { n: pendingCount }))) return;
    setPending(true);
    setError(null);
    try {
      await logout();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("settings.logoutFailed"));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <dl className="space-y-4">
        <div>
          <dt className="text-sm text-muted">{t("settings.displayName")}</dt>
          <dd className="mt-1 text-base">{user?.displayName}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">{t("settings.email")}</dt>
          <dd className="mt-1 break-all text-base">{user?.email}</dd>
        </div>
      </dl>
      <button
        type="button"
        onClick={() => void onLogout()}
        disabled={pending}
        className="mt-6 h-12 w-full border border-line text-sm text-foreground hover:border-danger hover:text-danger disabled:opacity-60"
      >
        {pending ? t("settings.loggingOut") : t("settings.logout")}
      </button>
      {error ? (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <AccountAccessSection />
      <DeleteAccountSection />
    </>
  );
}
