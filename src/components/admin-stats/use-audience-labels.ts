"use client";

import { useLocale, useTranslations } from "next-intl";
import type { AudienceFilterKey } from "@/lib/admin-stats/filters";

const DEVICES = new Set(["mobile", "tablet", "desktop"]);

/** Nom d'un pays ou d'une langue dans la langue de l'interface ; code brut si le navigateur ne le connaît pas. */
function displayName(names: Intl.DisplayNames, code: string) {
  try {
    return names.of(code) ?? code;
  } catch {
    // Code mal formé (en-tête de pays inattendu) : affiché tel quel, sans casser le classement.
    return code;
  }
}

/** Libellé lisible d'une valeur d'audience (pays, langue, appareil), la même dans les classements et les filtres. */
export function useAudienceLabels() {
  const t = useTranslations("adminStats.audience");
  const locale = useLocale();
  const regions = new Intl.DisplayNames([locale], { type: "region", fallback: "code" });
  const languages = new Intl.DisplayNames([locale], { type: "language", fallback: "code" });
  return (key: AudienceFilterKey, value: string) => {
    if (key === "country") return displayName(regions, value);
    if (key === "locale") return displayName(languages, value);
    if (key === "device" && DEVICES.has(value)) return t(`device.${value as "mobile" | "tablet" | "desktop"}`);
    return value;
  };
}
