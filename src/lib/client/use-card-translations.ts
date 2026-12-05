"use client";

import { useEffect, useState } from "react";
import { CARD_TEXT_LOCALE, loadCardTranslations, type CardTranslations } from "@/i18n/cards";
import type { Locale } from "@/i18n/config";

const NONE: CardTranslations = {};

/**
 * Traductions du site du texte des cartes dans une langue, chargées à la demande (un fichier par langue,
 * mis en cache par le navigateur). Vide pendant le chargement et pour les langues sans fichier.
 */
export function useCardTranslations(language: Locale): CardTranslations {
  const [loaded, setLoaded] = useState<{ language: Locale; translations: CardTranslations } | null>(null);
  useEffect(() => {
    if (language === CARD_TEXT_LOCALE) return;
    let current = true;
    // loadCardTranslations ne rejette jamais : une langue sans fichier (ou hors ligne) donne un dictionnaire vide.
    void loadCardTranslations(language).then((translations) => {
      if (current) setLoaded({ language, translations });
    });
    return () => {
      current = false;
    };
  }, [language]);
  return loaded?.language === language ? loaded.translations : NONE;
}
