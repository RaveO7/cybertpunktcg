/**
 * Catalogue public (/cartes, /en/cards, /de/karten…) : cartes de jeu actives, hors produits scellés,
 * avec le contenu de la langue de la page : impression officielle dans cette langue si elle existe
 * (nom, texte, image), sinon nom et image anglais et texte de règles traduit par le site s'il est à
 * jour, sinon texte anglais.
 */

import { hasOwnImage, thumbnailPath } from "@/lib/card-image";
import { isLegal } from "@/lib/deck-rules";
import { FRENCH_SOURCE_SET_CODE, isSealedSetCode, MAIN_SET_CODE } from "@/lib/reference-data";
import type { CardDTO, CatalogDTO, PrintingDTO } from "@/lib/types";
import { CARD_TEXT_LOCALE, translatedRulesText, type CardTranslations } from "@/i18n/cards";
import type { Locale } from "@/i18n/config";

/** Types de produits scellés rangés parmi les cartes du catalogue. */
const SEALED_CARD_TYPES = new Set(["Sealed", "Lot"]);

export type PublicPrinting = {
  id: string;
  setCode: string;
  setName: string;
  collectorNumber: string;
  rarity: string | null;
  language: string;
  artist: string | null;
  image: string | null;
  thumb: string | null;
  marketPrice: string | null;
  cardmarketProductId: number | null;
};

export type PublicCard = {
  id: string;
  slug: string;
  /** Impression affichée (française si elle existe sur la fiche française), ouverte dans l'explorateur. */
  mainPrintingId: string | null;
  /** Nom dans la langue de la page (repli anglais). */
  name: string;
  /** Nom anglais (celui que les joueurs cherchent souvent, quelle que soit leur langue). */
  englishName: string;
  /** Vrai si le texte de règles est dans la langue de la page (impression officielle ou traduction à jour). */
  translated: boolean;
  color: string | null;
  cardType: string | null;
  /** Faux pour une carte interdite en deck (tournoi). */
  legal: boolean;
  cost: number | null;
  power: number | null;
  ram: number | null;
  rulesText: string | null;
  flavorText: string | null;
  keywords: string[];
  tags: string[];
  image: string | null;
  thumb: string | null;
  artist: string | null;
  /** Prix de l'impression principale, sinon le plus bas des impressions. */
  marketPrice: string | null;
  /** Impression dont le prix est affiché (`marketPrice`), pour son historique. */
  pricePrintingId: string | null;
  printings: PublicPrinting[];
};

function collectorKey(value: string) {
  const beta = /^β/i.test(value) ? 1 : 0;
  const match = value.match(/(\d+)/);
  return { beta, number: match ? Number(match[1]) : Number.MAX_SAFE_INTEGER, value };
}

function compareCollector(a: string, b: string) {
  const left = collectorKey(a);
  const right = collectorKey(b);
  if (left.beta !== right.beta) return left.beta - right.beta;
  if (left.number !== right.number) return left.number - right.number;
  return left.value.localeCompare(right.value);
}

function setRank(code: string) {
  if (code === MAIN_SET_CODE) return 0;
  if (code === FRENCH_SOURCE_SET_CODE) return 1;
  return 2;
}

function sortPrintingsForCard(list: PrintingDTO[]) {
  return [...list].sort((a, b) => setRank(a.setCode) - setRank(b.setCode) || compareCollector(a.collectorNumber, b.collectorNumber));
}

/** Carte de jeu publiable : active, d'un type jouable, avec au moins une impression hors scellés. */
export function isGameCard(card: CardDTO, printings: PrintingDTO[]) {
  if (card.cardType && SEALED_CARD_TYPES.has(card.cardType)) return false;
  return printings.some((printing) => !isSealedSetCode(printing.setCode));
}

function englishName(card: CardDTO) {
  return card.subname ? `${card.name}: ${card.subname}` : card.name;
}

function amount(value: string | null) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toPublicCard(card: CardDTO, printings: PrintingDTO[], locale: Locale, translations: CardTranslations): PublicCard {
  const sorted = sortPrintingsForCard(printings.filter((printing) => !isSealedSetCode(printing.setCode)));
  const english = sorted.find((printing) => printing.language === CARD_TEXT_LOCALE) ?? sorted[0];
  // Impression officielle dans la langue de la page (aujourd'hui : le français).
  const localized =
    locale === CARD_TEXT_LOCALE ? undefined : sorted.find((printing) => printing.language === locale && printing.localizedName);
  const siteTranslation = localized ? null : translatedRulesText(translations, card.slug, card.rulesText);
  const main = localized ?? english;
  // Visuel : celui de l'impression principale, sinon un vrai visuel d'une autre impression avant le dos de carte.
  const pictured = hasOwnImage(main?.imagePath) ? main : (sorted.find((printing) => hasOwnImage(printing.imagePath)) ?? main);
  const priced = sorted.flatMap((printing) => {
    const value = amount(printing.marketPrice);
    return value === null ? [] : [{ id: printing.id, value }];
  });
  const mainPrice = amount(english?.marketPrice ?? null);
  const cheapest = priced.reduce<(typeof priced)[number] | null>((min, entry) => (min === null || entry.value < min.value ? entry : min), null);
  const shownPrice = mainPrice !== null && english ? { id: english.id, value: mainPrice } : cheapest;
  return {
    id: card.id,
    slug: card.slug,
    mainPrintingId: main?.id ?? null,
    name: localized?.localizedName ?? englishName(card),
    englishName: englishName(card),
    translated: locale === CARD_TEXT_LOCALE || Boolean(localized) || siteTranslation !== null,
    color: card.color,
    cardType: card.cardType,
    legal: isLegal(card),
    cost: card.cost,
    power: card.power,
    ram: card.ram,
    rulesText: localized?.printedRulesText ?? siteTranslation ?? card.rulesText,
    flavorText: localized ? null : card.flavorText,
    keywords: card.keywords,
    tags: card.tags,
    image: pictured?.imagePath ?? null,
    thumb: thumbnailPath(pictured?.imagePath) ?? pictured?.imagePath ?? null,
    artist: main?.artist ?? english?.artist ?? null,
    marketPrice: shownPrice ? shownPrice.value.toFixed(2) : null,
    pricePrintingId: shownPrice?.id ?? null,
    printings: sorted.map((printing) => ({
      id: printing.id,
      setCode: printing.setCode,
      setName: printing.setName,
      collectorNumber: printing.collectorNumber,
      rarity: printing.rarity,
      language: printing.language,
      artist: printing.artist,
      image: printing.imagePath,
      thumb: thumbnailPath(printing.imagePath) ?? printing.imagePath,
      marketPrice: printing.marketPrice,
      cardmarketProductId: printing.cardmarketProductId,
    })),
  };
}

/** Ordre du catalogue : numéro de collection de l'impression principale anglaise. */
function catalogOrder(card: PublicCard) {
  return card.printings.find((printing) => printing.language === CARD_TEXT_LOCALE) ?? card.printings[0];
}

/** Toutes les cartes publiques dans l'ordre du catalogue. */
export function publicCards(catalog: CatalogDTO, locale: Locale, translations: CardTranslations = {}): PublicCard[] {
  const byCard = new Map<string, PrintingDTO[]>();
  for (const printing of catalog.printings) {
    const list = byCard.get(printing.cardId);
    if (list) list.push(printing);
    else byCard.set(printing.cardId, [printing]);
  }
  return catalog.cards
    .filter((card) => isGameCard(card, byCard.get(card.id) ?? []))
    .map((card) => toPublicCard(card, byCard.get(card.id) ?? [], locale, translations))
    .sort((a, b) => {
      const left = catalogOrder(a);
      const right = catalogOrder(b);
      return setRank(left.setCode) - setRank(right.setCode) || compareCollector(left.collectorNumber, right.collectorNumber) || a.slug.localeCompare(b.slug);
    });
}

/** Fiche d'une carte et ses liens : précédente, suivante et jusqu'à 6 cartes de la même couleur. */
export function cardWithNeighbours(cards: PublicCard[], slug: string) {
  const index = cards.findIndex((card) => card.slug === slug);
  if (index === -1) return null;
  const card = cards[index];
  // Cartes de la même couleur les plus proches dans l'ordre du catalogue (distance calculée une fois, pas d'indexOf dans le tri).
  const sameColor = card.color
    ? cards
        .map((other, position) => ({ other, distance: Math.abs(position - index) }))
        .filter(({ other, distance }) => other.color === card.color && other.slug !== card.slug && distance > 1)
        .sort((a, b) => a.distance - b.distance)
        .map(({ other }) => other)
    : [];
  return {
    card,
    previous: index > 0 ? cards[index - 1] : null,
    next: index < cards.length - 1 ? cards[index + 1] : null,
    sameColor: sameColor.slice(0, 6),
  };
}
