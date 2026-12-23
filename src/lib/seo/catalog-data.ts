import { cache } from "react";
import { unstable_cache } from "next/cache";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { CATALOG_CACHE_TAG, loadCatalogCached } from "@/lib/catalog";
import { loadPrintingPriceHistory } from "@/lib/investment-history";
import { cardMetaDecks } from "@/lib/meta-decks/card-decks";
import { prisma } from "@/lib/prisma";
import { loadCardTranslations } from "@/i18n/cards";
import { LOCALES, type Locale } from "@/i18n/config";
import { publicCards, type PublicCard } from "@/lib/seo/public-catalog";

/**
 * Cartes du catalogue public dans une langue (lecture du catalogue en cache, invalidé à l'import des
 * prix), avec les traductions du texte de règles du site pour cette langue. `cache` : calculé une fois
 * par rendu, partagé entre generateMetadata et la page.
 */
export const loadPublicCards = cache((locale: Locale) => {
  if (process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD) return computePublicCards(locale);
  let cards = buildMemo.get(locale);
  if (!cards) {
    cards = computePublicCards(locale);
    buildMemo.set(locale, cards);
  }
  return cards;
});

/**
 * Pendant le build seulement : cartes calculées une fois par langue et par processus. Sans elle, chacune
 * des ~800 pages prérendues relisait et retriait le catalogue entier (5,6 s sur 59 s de génération
 * statique avec un seul worker, comme sur Vercel). En service, le catalogue change à l'import des prix :
 * pas de mémoire entre deux rendus.
 */
const buildMemo = new Map<Locale, Promise<PublicCard[]>>();

async function computePublicCards(locale: Locale) {
  const [catalog, translations] = await Promise.all([loadCatalogCached(), loadCardTranslations(locale)]);
  return publicCards(catalog, locale, translations);
}

/**
 * Langues dans lesquelles une fiche est indexée : celles où son texte est dans la langue de la page. Une
 * fiche non traduite reprend le texte anglais : un doublon de la version anglaise pour les moteurs.
 */
export async function cardIndexableLocales(slug: string): Promise<Locale[]> {
  const byLocale = await loadPublicCardsByLocale();
  return LOCALES.filter((locale) => byLocale.get(locale)?.find((card) => card.slug === slug)?.translated);
}

/** Cartes publiques de chaque langue (pour savoir dans quelles langues une page est traduite). */
export async function loadPublicCardsByLocale(): Promise<Map<Locale, PublicCard[]>> {
  return new Map(await Promise.all(LOCALES.map(async (locale) => [locale, await loadPublicCards(locale)] as const)));
}

/**
 * Historique de prix public d'une impression (fiche de carte), en cache partagé : chaque fiche existe dans
 * cinq langues, l'historique n'est lu qu'une fois. Invalidé avec le catalogue à l'import des prix.
 */
export const loadPublicPriceHistory = unstable_cache(loadPrintingPriceHistory, ["public-price-history"], {
  tags: [CATALOG_CACHE_TAG],
  revalidate: 3600,
});

/** Date du dernier import des prix Cardmarket (ISO), ou null. */
export const latestPriceDate = unstable_cache(
  async () => {
    const result = await prisma.price.aggregate({
      where: { kind: "trend", source: { code: "cardmarket" } },
      _max: { updatedAt: true },
    });
    return result._max.updatedAt?.toISOString() ?? null;
  },
  ["public-price-date"],
  { tags: [CATALOG_CACHE_TAG], revalidate: 3600 },
);

/** Decks du méta qui jouent une carte, en cache partagé entre les cinq langues de sa fiche. */
export const loadCardMetaDecks = unstable_cache((cardId: string) => cardMetaDecks(prisma, cardId), ["public-card-meta-decks"], { revalidate: 3600 });
