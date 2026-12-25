"use client";

import { useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { OfflineSection } from "@/components/OfflineSection";
import { usePreferences } from "@/components/PreferencesProvider";
import { PushSettingsSection } from "@/components/PushNotifications";
import { AccountAccessSection } from "@/components/settings/AccountAccessSection";
import { DataSection } from "@/components/settings/DataSection";
import { DefaultsSection } from "@/components/settings/DefaultsSection";
import { DeleteAccountSection } from "@/components/settings/DeleteAccountSection";
import { ShareSection } from "@/components/settings/ShareSection";
import { SkeletonBlock } from "@/components/site/ScreenSkeleton";
import { LANGUAGES, type Locale } from "@/i18n/config";
import { chooseLocale } from "@/i18n/choose-locale";
import { Link } from "@/i18n/navigation";
import { EXTENSION_DOWNLOAD_PATH } from "@/lib/listing/extension-download";

// Un lien vers une adresse chrome:// ne peut pas être ouvert depuis une page web (le navigateur le bloque) :
// on affiche l'adresse comme un bouton qui la copie, à coller dans la barre d'adresse.
function CopyExtensionAddress({ children }: { children: ReactNode }) {
  const t = useTranslations("settings");
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={t("extensionCopyHint")}
      onClick={() => {
        void navigator.clipboard.writeText("chrome://extensions").then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          },
          // Copie indisponible (contexte non sécurisé) : l'adresse reste affichée et sélectionnable à la main.
          () => {},
        );
      }}
      className="font-mono text-cyan underline decoration-dotted underline-offset-2 hover:text-cyan/80"
    >
      {copied ? t("extensionCopied") : children}
    </button>
  );
}

export function SettingsScreen() {
  const { user, logout, catalog, pendingCount } = useCollection();
  const t = useTranslations();
  const locale = useLocale();
  const { prefs, setPrefs } = usePreferences();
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

  // Rendu aussi avant la vérification de session (page Paramètres) : seuls le nom et l'e-mail attendent le compte.
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-8">
      <p className="font-mono text-xs tracking-[0.18em] text-cyan">{t("settings.eyebrow")}</p>
      <h1 className="mt-1 text-3xl text-yellow">{t("settings.title")}</h1>
      <p className="mt-2 text-sm text-muted">{t("settings.subtitle")}</p>

      <dl className="mt-8 space-y-4 border-t border-line pt-6">
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-muted">{t("settings.displayName")}</dt>
          <dd className="mt-1 text-base text-foreground">{user ? user.displayName : <SkeletonBlock className="h-6 w-40" />}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-muted">{t("settings.email")}</dt>
          <dd className="mt-1 break-all text-base text-foreground">{user ? user.email : <SkeletonBlock className="h-6 w-56" />}</dd>
        </div>
      </dl>

      {user?.isAdmin ? (
        <Link
          href="/admin"
          className="mt-6 flex h-12 w-full items-center justify-center border border-cyan text-sm text-cyan hover:bg-cyan/10"
        >
          {t("shops.adminLink")}
        </Link>
      ) : null}

      <section className="mt-8 border-t border-line pt-6">
        <h2 className="text-xs uppercase tracking-[0.14em] text-muted">{t("settings.evaluation")}</h2>
        <p className="mt-2 text-sm text-muted">{t("settings.evaluationHint")}</p>
        <Link
          href="/parametres/evaluation"
          className="mt-4 flex h-12 w-full items-center justify-center border border-cyan text-sm text-cyan hover:bg-cyan/10"
        >
          {t("settings.evaluationOpen")}
        </Link>
        <details className="mt-4 border border-line bg-panel/40 text-sm">
          <summary className="cursor-pointer px-3 py-2 font-semibold">{t("settings.extensionSummary")}</summary>
          <div className="flex flex-col gap-3 px-3 pb-3">
            <p className="text-muted">{t("settings.extensionIntro")}</p>
            <a
              href={EXTENSION_DOWNLOAD_PATH}
              download
              className="self-start border border-cyan px-4 py-2 font-semibold text-cyan hover:bg-cyan/10"
            >
              {t("settings.extensionDownload")}
            </a>
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-muted">
              <li>{t("settings.extensionStep1")}</li>
              <li>
                {t.rich("settings.extensionStepOpen", {
                  addr: (chunks) => <CopyExtensionAddress>{chunks}</CopyExtensionAddress>,
                })}
              </li>
              <li>
                {t("settings.extensionStepDev")}{" "}
                <span className="text-yellow">{t("settings.extensionStepDevWarning")}</span>
              </li>
              <li>{t("settings.extensionStep3")}</li>
            </ol>
            <p className="text-muted">{t("settings.extensionAfter")}</p>
          </div>
        </details>
      </section>

      <section className="mt-8 border-t border-line pt-6">
        <h2 className="text-xs uppercase tracking-[0.14em] text-muted">{t("shops.manageTitle")}</h2>
        <p className="mt-2 text-sm text-muted">{t("shops.manageSubtitle")}</p>
        <Link
          href="/compte/boutique"
          className="mt-4 flex h-12 w-full items-center justify-center border border-line text-sm text-foreground hover:border-cyan hover:text-cyan"
        >
          {t("shops.manageTitle")}
        </Link>
      </section>

      <section className="mt-8 border-t border-line pt-6">
        <h2 className="text-xs uppercase tracking-[0.14em] text-muted">{t("settings.language")}</h2>
        <p className="mt-2 text-sm text-muted">{t("settings.languageHint")}</p>
        <label className="mt-4 block text-sm">
          <span className="sr-only">{t("settings.language")}</span>
          <select
            className="h-12 w-full border border-line-field bg-background px-3 text-base outline-none focus:border-cyan"
            value={locale}
            aria-label={t("settings.language")}
            onChange={(event) => chooseLocale(event.target.value as Locale)}
          >
            {LANGUAGES.map((entry) => (
              <option key={entry.code} value={entry.code} lang={entry.code}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="mt-8 border-t border-line pt-6">
        <h2 className="text-xs uppercase tracking-[0.14em] text-muted">{t("settings.theme")}</h2>
        <p className="mt-2 text-sm text-muted">{t("settings.themeHint")}</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {(
            [
              { value: "dark", label: t("settings.themeDark") },
              { value: "light", label: t("settings.themeLight") },
            ] as const
          ).map((option) => {
            const active = prefs.theme === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setPrefs({ theme: option.value })}
                aria-pressed={active}
                className={`h-12 border text-sm ${
                  active
                    ? "border-cyan bg-cyan/10 text-cyan"
                    : "border-line text-muted hover:border-cyan hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </section>

      <ShareSection />

      <DefaultsSection />

      <PushSettingsSection />

      <OfflineSection catalog={catalog} />

      <DataSection />

      {user ? <AccountAccessSection /> : null}

      {error ? (
        <p className="mt-6 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        onClick={() => void onLogout()}
        disabled={pending}
        className="mt-8 h-12 w-full border border-line text-sm text-muted hover:border-danger hover:text-danger disabled:opacity-60"
      >
        {pending ? t("settings.loggingOut") : t("settings.logout")}
      </button>

      <DeleteAccountSection />
    </div>
  );
}
