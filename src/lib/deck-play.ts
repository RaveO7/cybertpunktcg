import { CARD_TEXT_LOCALE, translatedRulesText, type CardTranslations } from "@/i18n/cards";
import type { Locale } from "@/i18n/config";
import { hasOwnImage } from "@/lib/card-image";
import { cardLabel, compareDeckLines, type DeckEntry, type DeckLine } from "@/lib/deck-rules";
import { TYPE_ORDER } from "@/lib/reference-data";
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

/** Section de la table de jeu : un type de carte (ordre des listes de deck), ou « other » pour les types inconnus. */
export type PlaySection = { key: (typeof TYPE_ORDER)[number] | "other"; lines: DeckLine[] };

/** Lignes de `playOrder` regroupées par type, dans l'ordre Legend, Unit, Gear, Program, puis les autres. */
export function playSections(lines: DeckLine[]): PlaySection[] {
  const known = (type: string | null) => TYPE_ORDER.some((entry) => entry === type);
  return [
    ...TYPE_ORDER.map((type) => ({ key: type, lines: lines.filter((line) => line.card.cardType === type) })),
    { key: "other" as const, lines: lines.filter((line) => !known(line.card.cardType)) },
  ].filter((section) => section.lines.length > 0);
}

/**
 * Version d'une carte dans une langue. `source` qualifie le texte d'effet : impression officielle (ou carte
 * sans effet), traduction du site, ou texte anglais faute de mieux. `imageInLanguage` : l'image imprime déjà
 * le texte dans cette langue (sinon la grille écrit l'effet sous l'image).
 */
export type CardFace = {
  name: string;
  imagePath: string | null;
  imageInLanguage: boolean;
  rulesText: string;
  source: "official" | "site" | "english";
};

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
  const shown = {
    name: official?.localizedName || cardLabel(card),
    imagePath,
    imageInLanguage: language === CARD_TEXT_LOCALE || hasOwnImage(official?.imagePath),
  };
  const officialText = official?.printedRulesText?.trim();
  if (officialText) return { ...shown, rulesText: officialText, source: "official" };
  if (language === CARD_TEXT_LOCALE || !englishText) return { ...shown, rulesText: englishText, source: "official" };
  const translated = translatedRulesText(translations, card.slug, card.rulesText);
  return translated ? { ...shown, rulesText: translated, source: "site" } : { ...shown, rulesText: englishText, source: "english" };
}

/** Change une langue de la paire ; choisir celle de l'autre côté échange les deux. */
export function withPlayLanguage(pair: PlayLanguages, side: 0 | 1, language: Locale): PlayLanguages {
  const other = pair[1 - side];
  if (language === other) return [pair[1], pair[0]];
  return side === 0 ? [language, other] : [other, language];
}
