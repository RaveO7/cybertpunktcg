import { notFound } from "next/navigation";
import { SettingsSectionScreen } from "@/components/settings/SettingsSectionScreen";
import { privateMetadata } from "@/lib/seo/metadata";
import { isSettingsSection, SETTINGS_SECTIONS } from "@/lib/settings-sections";

// Page privée, derrière connexion : jamais indexée.
export const metadata = privateMetadata;

export function generateStaticParams() {
  return SETTINGS_SECTIONS.map((section) => ({ section }));
}

export default async function SettingsSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!isSettingsSection(section)) notFound();
  return <SettingsSectionScreen section={section} />;
}
