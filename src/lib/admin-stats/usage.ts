import { pathnames } from "@/i18n/routing";
import { prisma } from "../prisma";
import { countTrend, type DateRange, type Ranked } from "./count";
import type { Period } from "./period";

const TOP = 10;
const CARD_PAGE = "/cartes/";
// Autres pages sous « /cartes/ » (extension, illustrateur, couleur…) : pas des fiches de carte.
const NOT_CARD_PAGES = Object.keys(pathnames)
  .filter((route) => route.startsWith(CARD_PAGE) && route !== `${CARD_PAGE}[slug]`)
  .map((route) => route.replace("[slug]", ""));

type Where = { createdAt: DateRange };

/** Valeurs les plus fréquentes d'un événement d'usage. */
async function topValues(name: string, where: Where & { count?: number }) {
  const rows = await prisma.usageEvent.groupBy({
    by: ["value"],
    where: { ...where, name },
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
    take: TOP,
  });
  return rows.map((row) => ({ key: row.value, count: row._count.id }));
}

/** Ajouts de cartes : les impressions d'une même carte sont regroupées sous son nom. */
async function topCardsAdded(name: "collection-add" | "wishlist-add", where: Where): Promise<Ranked[]> {
  const rows = await prisma.usageEvent.groupBy({ by: ["value"], where: { ...where, name }, _count: { id: true } });
  const printings = await prisma.printing.findMany({
    where: { id: { in: rows.map((row) => row.value) } },
    select: { id: true, card: { select: { displayName: true } } },
  });
  const nameOf = new Map(printings.map((printing) => [printing.id, printing.card.displayName]));
  const byCard = new Map<string, number>();
  for (const row of rows) {
    const card = nameOf.get(row.value) ?? row.value;
    byCard.set(card, (byCard.get(card) ?? 0) + row._count.id);
  }
  return [...byCard].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count).slice(0, TOP);
}

/** Fiches de cartes les plus consultées, d'après les pages vues (« /cartes/<slug> »), sous le nom de la carte. */
async function topCardsViewed(where: Where): Promise<Ranked[]> {
  const rows = await prisma.pageView.groupBy({
    by: ["path"],
    where: { ...where, path: { startsWith: CARD_PAGE }, NOT: NOT_CARD_PAGES.map((prefix) => ({ path: { startsWith: prefix } })) },
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
    take: TOP,
  });
  const slugs = rows.map((row) => row.path.slice(CARD_PAGE.length));
  const cards = await prisma.card.findMany({ where: { slug: { in: slugs } }, select: { slug: true, displayName: true } });
  const nameOf = new Map(cards.map((card) => [card.slug, card.displayName]));
  return rows.map((row, index) => ({ key: nameOf.get(slugs[index]) ?? slugs[index], count: row._count.id }));
}

/** Bloc Usage (cf. specs/admin/statistics) : recherches, filtres, cartes consultées et ajoutées, imports. */
export async function usageStats(period: Period) {
  const where: Where = { createdAt: { gte: period.start, lt: period.end } };
  const imports = (value: string) =>
    countTrend(period, (range) => prisma.usageEvent.count({ where: { createdAt: range, name: "import", value } }));
  const [searches, emptySearches, filters, cardsViewed, collectionAdds, wishlistAdds, collectionImports, deckImports] =
    await Promise.all([
      topValues("search", where),
      topValues("search", { ...where, count: 0 }),
      topValues("filter", where),
      topCardsViewed(where),
      topCardsAdded("collection-add", where),
      topCardsAdded("wishlist-add", where),
      imports("collection"),
      imports("deck"),
    ]);
  return { searches, emptySearches, filters, cardsViewed, collectionAdds, wishlistAdds, collectionImports, deckImports };
}
