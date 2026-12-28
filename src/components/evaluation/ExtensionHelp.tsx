"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { EXTENSION_DOWNLOAD_PATH } from "@/lib/listing/extension-download";

export const EXTENSION_HELP_ID = "extension";

/** Déplie le bloc avant que le navigateur y descende (lien affiché quand un site refuse la lecture). */
export function openExtensionHelp() {
  const block = document.getElementById(EXTENSION_HELP_ID);
  if (block instanceof HTMLDetailsElement) block.open = true;
}

// Un lien vers une adresse chrome:// ne peut pas être ouvert depuis une page web (le navigateur le bloque) :
// on affiche l'adresse comme un bouton qui la copie, à coller dans la barre d'adresse.
function CopyExtensionAddress({ children }: { children: ReactNode }) {
  const t = useTranslations("evaluation");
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

/** Extension de navigateur qui lit une annonce refusée au serveur : téléchargement et étapes d'installation. */
export function ExtensionHelp() {
  const t = useTranslations("evaluation");
  return (
    <details id={EXTENSION_HELP_ID} className="border border-line bg-panel/40 text-sm">
      <summary className="cursor-pointer px-3 py-3 font-semibold">{t("extensionSummary")}</summary>
      <div className="flex flex-col gap-3 px-3 pb-3">
        <p className="text-muted">{t("extensionIntro")}</p>
        <a href={EXTENSION_DOWNLOAD_PATH} download className="self-start border border-cyan px-4 py-2 font-semibold text-cyan hover:bg-cyan/10">
          {t("extensionDownload")}
        </a>
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-muted">
          <li>{t("extensionStep1")}</li>
          <li>{t.rich("extensionStepOpen", { addr: (chunks) => <CopyExtensionAddress>{chunks}</CopyExtensionAddress> })}</li>
          <li>
            {t("extensionStepDev")} <span className="text-yellow">{t("extensionStepDevWarning")}</span>
          </li>
          <li>{t("extensionStep3")}</li>
        </ol>
        <p className="text-muted">{t("extensionAfter")}</p>
      </div>
    </details>
  );
}
