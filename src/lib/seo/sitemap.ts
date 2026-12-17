import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { loadCatalog } from "@/lib/catalog";
import { isSealedSetCode } from "@/lib/reference-data";
import { loadCardTranslations } from "@/i18n/cards";
import { INTERNATIONAL_LOCALE, LOCALES, type Locale } from "@/i18n/config";
import { languageAlternates, localizedPath, type PublicRouteKey } from "@/i18n/paths";
import { latestReportImport, listReportSlugs } from "@/lib/meta-decks/reports";
import { allCardHubs, HUB_KINDS, HUB_ROUTES, hubIndexableLocales } from "@/lib/seo/card-hubs";
import { publicCards, type PublicCard } from "@/lib/seo/public-catalog";
import { absoluteUrl } from "@/lib/seo/site";

/** Tournois terminés gardés dans le sitemap (résultats) pendant 180 jours après leur début. */
export const SITEMAP_TOURNAMENT_DAYS = 180;
const DAY_MS = 24 * 60 * 60_000;
const SEALED_CARD_TYPES = ["Sealed", "Lot"];

type Entry = MetadataRoute.Sitemap[number];
type CardsByLocale = Map<Locale, PublicCard[]>;

/**
 * Une entrée par langue indexée, chacune déclarant toutes ces versions (et x-default, comme le HTML)
 * comme alternatives.
 */
function localized(key: PublicRouteKey, params: Record<string, string> = {}, lastModified?: Date, locales: readonly Locale[] = LOCALES): Entry[] {
  const languages = Object.fromEntries(Object.entries(languageAlternates(key, params, locales)).map(([lang, path]) => [lang, absoluteUrl(path)]));
  return locales.map((locale) => ({
    url: absoluteUrl(localizedPath(key, locale, params)),
    ...(lastModified ? { lastModified } : {}),
    alternates: { languages },
  }));
}

function latest(dates: Date[]): Date {
  return dates.reduce((max, date) => (date > max ? date : max));
}

/** Pages qui affichent le catalogue : elles changent avec la dernière carte modifiée. */
const CATALOG_PAGES: PublicRouteKey[] = ["home", "cards"];
const FIXED_PAGES: PublicRouteKey[] = ["legalNotice", "terms", "privacy"];

/** Pages fixes : accueil et catalogue datés par le catalogue, pages légales sans date (aucune trace de leur modification). */
export function staticSitemapEntries(catalogUpdatedAt: Date | null): Entry[] {
  return [
    ...CATALOG_PAGES.flatMap((key) => localized(key, {}, catalogUpdatedAt ?? undefined)),
    ...FIXED_PAGES.flatMap((key) => localized(key)),
  ];
}

/** Cartes publiques de chaque langue, lues une fois pour tout le sitemap. */
async function publicCardsByLocale(): Promise<CardsByLocale> {
  const catalog = await loadCatalog();
  const entries = await Promise.all(LOCALES.map(async (locale) => [locale, publicCards(catalog, locale, await loadCardTranslations(locale))] as const));
  return new Map(entries);
}

/**
 * Fiches des cartes (hors produits scellés), datées de leur dernière modification ou de celle d'un de
 * leurs tirages, dans les seules langues où leur texte est traduit (sinon : doublon de la version anglaise).
 */
export async function cardSitemapEntries(cardsByLocale?: CardsByLocale): Promise<Entry[]> {
  const byLocale = cardsByLocale ?? (await publicCardsByLocale());
  const translated = new Map(LOCALES.map((locale) => [locale, new Set((byLocale.get(locale) ?? []).filter((card) => card.translated).map((card) => card.slug))]));
  const cards = await prisma.card.findMany({
    where: { isActive: true, OR: [{ cardType: null }, { cardType: { notIn: SEALED_CARD_TYPES } }] },
    select: { slug: true, updatedAt: true, printings: { where: { isActive: true }, select: { updatedAt: true, set: { select: { code: true } } } } },
    orderBy: { slug: "asc" },
  });
  return cards
    .filter((card) => card.printings.some((printing) => !isSealedSetCode(printing.set.code)))
    .flatMap((card) =>
      localized(
        "card",
        { slug: card.slug },
        latest([card.updatedAt, ...card.printings.map((p) => p.updatedAt)]),
        LOCALES.filter((locale) => translated.get(locale)?.has(card.slug)),
      ),
    );
}

/**
 * Pages carrefour (extensions, affiliations, illustrateurs, couleurs, personnages), datées comme le
 * catalogue, dans les langues où elles sont indexées.
 */
function hubSitemapEntries(cardsByLocale: CardsByLocale, catalogUpdatedAt: Date | null): Entry[] {
  const hubs = allCardHubs(cardsByLocale.get(INTERNATIONAL_LOCALE) ?? []);
  return HUB_KINDS.flatMap((kind) =>
    hubs[kind].flatMap((hub) => localized(HUB_ROUTES[kind], { slug: hub.slug }, catalogUpdatedAt ?? undefined, hubIndexableLocales(hub, cardsByLocale))),
  );
}

/** Toutes les pages publiques indexables, avec leurs versions linguistiques et leur date de modification. */
export async function buildSitemap(now = new Date()): Promise<MetadataRoute.Sitemap> {
  const since = new Date(now.getTime() - SITEMAP_TOURNAMENT_DAYS * DAY_MS);
  const byLocale = await publicCardsByLocale();
  const [cards, shops, tournaments, meta, reports, reportsUpdatedAt] = await Promise.all([
    cardSitemapEntries(byLocale),
    prisma.shop.findMany({ where: { status: { not: "rejected" } }, select: { slug: true, updatedAt: true }, orderBy: { slug: "asc" } }),
    prisma.tournament.findMany({
      where: { visibility: "public", status: { not: "annule" }, startsAt: { gte: since } },
      select: { id: true, updatedAt: true },
      orderBy: { startsAt: "asc" },
    }),
    // Decks méta : datés par le classement le plus récent (import quotidien).
    prisma.metaDeck.aggregate({ _max: { lastPlacedAt: true } }),
    // Rapports méta (hors LJD) : chacun daté par son dernier import, l'index par le plus récent.
    listReportSlugs(prisma),
    latestReportImport(prisma),
  ]);

  const cardDates = cards.flatMap((entry) => (entry.lastModified instanceof Date ? [entry.lastModified] : []));
  const catalogUpdatedAt = cardDates.length ? latest(cardDates) : null;
  return [
    ...staticSitemapEntries(catalogUpdatedAt),
    ...cards,
    ...hubSitemapEntries(byLocale, catalogUpdatedAt),
    ...localized("metaDecks", {}, meta._max.lastPlacedAt ?? undefined),
    ...localized("metaReports", {}, reportsUpdatedAt ?? undefined),
    ...reports.flatMap((report) => localized("metaReport", { slug: report.slug }, report.importedAt)),
    ...shops.flatMap((shop) => localized("shop", { slug: shop.slug }, shop.updatedAt)),
    ...tournaments.flatMap((t) => localized("tournament", { id: t.id }, t.updatedAt)),
  ];
}
