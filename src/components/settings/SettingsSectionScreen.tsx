"use client";

import { useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { OfflineSection } from "@/components/OfflineSection";
import { PushSettingsSection } from "@/components/PushNotifications";
import { Link } from "@/i18n/navigation";
import type { SettingsSection } from "@/lib/settings-sections";
import { AccountSection } from "./AccountSection";
import { DataSection } from "./DataSection";
import { DefaultsSection } from "./DefaultsSection";
import { DisplaySection } from "./DisplaySection";
import { SECTION_TITLE } from "./section-title";
import { ShareSection } from "./ShareSection";

/** Page d'un sujet des paramètres. */
export function SettingsSectionScreen({ section }: { section: SettingsSection }) {
  const t = useTranslations();
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-8">
      <Link href="/parametres" className="inline-flex min-h-11 items-center text-sm text-cyan hover:underline">
        ← {t("settings.title")}
      </Link>
      <h1 className="mb-6 mt-1 text-3xl text-yellow">{t(SECTION_TITLE[section])}</h1>
      <SectionContent section={section} />
    </div>
  );
}

function SectionContent({ section }: { section: SettingsSection }) {
  const { catalog } = useCollection();
  switch (section) {
    case "compte":
      return <AccountSection />;
    case "affichage":
      return <DisplaySection />;
    case "cartes":
      return <DefaultsSection />;
    case "partage":
      return <ShareSection />;
    case "notifications":
      return <PushSettingsSection />;
    case "hors-ligne":
      return <OfflineSection catalog={catalog} />;
    case "donnees":
      return <DataSection />;
  }
}
