import type { MessageKey } from "@/i18n/translator";
import type { SettingsSection } from "@/lib/settings-sections";

/** Titre de chaque page des paramètres, le même dans la liste et sur la page. */
export const SECTION_TITLE = {
  compte: "settings.account",
  affichage: "settings.display",
  cartes: "settings.collectionDefaults",
  partage: "settings.shareTitle",
  notifications: "settings.pushTitle",
  "hors-ligne": "offline.title",
  donnees: "settings.data",
} as const satisfies Record<SettingsSection, MessageKey>;
