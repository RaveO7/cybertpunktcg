"use client";

import { useTranslations } from "next-intl";

/** Libellés traduits des langues de carte (code → nom), pour les sélecteurs de langue. */
export function useLanguageLabels(): Record<string, string> {
  const t = useTranslations();
  return {
    en: t("common.english"),
    fr: t("common.french"),
    de: t("common.german"),
    es: t("common.spanish"),
    it: t("common.italian"),
  };
}
