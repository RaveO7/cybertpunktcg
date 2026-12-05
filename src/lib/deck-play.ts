import { CARD_TEXT_LOCALE, translatedRulesText, type CardTranslations } from "@/i18n/cards";
import type { Locale } from "@/i18n/config";
import { hasOwnImage } from "@/lib/card-image";
import { cardLabel, compareDeckLines, type DeckEntry, type DeckLine } from "@/lib/deck-rules";
import type { CardDTO, PrintingDTO } from "@/lib/types";

/** Les deux langues entre lesquelles le mode Play bascule ; la première est celle de l'ouverture. */
export type PlayLanguages = readonly [Locale, Locale];

/** Cartes du mode Play : une ligne par carte connue, dans l'ordre des listes de deck (Legends d'abord). */
export function playOrder(entries: DeckEntry[], cardsById: Map<string, CardDTO>): DeckLine[] {
  return entries
    .flatMap((entry) => {
      const card = cardsById.get(entry.cardId);
      return card && entry.quantity > 0 ? [{ card, quantity: entry.quantity }] : [];
    })
    .sort(compareDeckLines);
}

/**
 * Version d'une carte dans une langue. `source` qualifie le texte d'effet : impression officielle (ou carte
 * sans effet), traduction du site, ou texte anglais faute de mieux.
 */
export type CardFace = { name: string; imagePath: string | null; rulesText: string; source: "official" | "site" | "english" };

/** Visuel propre d'abord, puis l'ordre reçu. */
function pictured(printings: PrintingDTO[]) {
  return printings.find((printing) => hasOwnImage(printing.imagePath)) ?? printings[0];
}

export function cardFace(card: CardDTO, printings: PrintingDTO[], language: Locale, translations: CardTranslations): CardFace {
  const english = pictured([...printings.filter((printing) => printing.language === CARD_TEXT_LOCALE), ...printings]);
  const englishText = card.rulesText?.trim() ?? "";
  const official =
    language === CARD_TEXT_LOCALE
      ? undefined
      : pictured(printings.filter((printing) => printing.language === language && (printing.localizedName || printing.printedRulesText?.trim())));
  const imagePath = [official?.imagePath, english?.imagePath].find(hasOwnImage) ?? english?.imagePath ?? null;
  const name = official?.localizedName || cardLabel(card);
  const officialText = official?.printedRulesText?.trim();
  if (officialText) return { name, imagePath, rulesText: officialText, source: "official" };
  if (language === CARD_TEXT_LOCALE || !englishText) return { name, imagePath, rulesText: englishText, source: "official" };
  const translated = translatedRulesText(translations, card.slug, card.rulesText);
  return translated
    ? { name, imagePath, rulesText: translated, source: "site" }
    : { name, imagePath, rulesText: englishText, source: "english" };
}

/** Change une langue de la paire ; choisir celle de l'autre côté échange les deux. */
export function withPlayLanguage(pair: PlayLanguages, side: 0 | 1, language: Locale): PlayLanguages {
  const other = pair[1 - side];
  if (language === other) return [pair[1], pair[0]];
  return side === 0 ? [language, other] : [other, language];
}
