import { getLocale, getTranslations } from "next-intl/server";
import { DecksTabs } from "@/components/decks/DecksTabs";
import { MetaDeckList } from "@/components/decks/meta/MetaDeckList";
import { Link } from "@/i18n/navigation";
import { META_MAX_PAGES, metaDecksQuerySchema } from "@/lib/api-schemas";
import { cardLanguage } from "@/lib/cards/default-printing";
import { matchesMetaFilter } from "@/lib/meta-decks/filters";
import { listMetaDecks, META_PAGE_SIZE, metaDeckFilters } from "@/lib/meta-decks/read";
import { listPreconDecks } from "@/lib/precon-decks/read";
import { prisma } from "@/lib/prisma";
import { pageMetadata } from "@/lib/seo/metadata";

/**
 * Page publique et indexée : les decks du méta répondent aux recherches « Cyberpunk TCG meta decks ».
 * Les vues filtrées (?legend=…) ont pour canonique la liste complète.
 */
export async function generateMetadata() {
  const locale = await getLocale();
  const t = await getTranslations({ locale, namespace: "decks" });
  return pageMetadata({ locale, page: { key: "metaDecks" }, title: t("meta.metaTitle"), description: t("meta.metaDescription") });
}

/** Onglet Méta : decks importés chaque jour (cf. specs/decks/meta), complétion calculée côté client. */
export default async function MetaDecksPage({ params, searchParams }: PageProps<"/[locale]/decks/meta">) {
  const [{ locale }, raw] = await Promise.all([params, searchParams]);
  const language = cardLanguage(locale);
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const query = metaDecksQuerySchema.parse({ sort: first(raw.sort), pages: first(raw.pages), colors: first(raw.colors), legend: first(raw.legend) });
  const filter = { colors: query.colors, legend: query.legend };
  const { facets, ids } = await metaDeckFilters(prisma, filter);
  const [t, { decks, hasMore }, allPrecons] = await Promise.all([
    getTranslations("decks"),
    listMetaDecks(prisma, query.sort, query.pages * META_PAGE_SIZE, language, ids ?? undefined),
    listPreconDecks(prisma, language),
  ]);
  const precons = allPrecons.filter((deck) => matchesMetaFilter(deck.legends, filter));
  return (
    <div className="flex min-w-0 flex-col">
      <div className="mx-auto flex w-full min-w-0 max-w-[1100px] flex-col gap-3 px-3 pt-4 sm:px-4 sm:pt-6">
        <div>
          <h1 className="text-2xl text-yellow sm:text-4xl">{t("meta.title")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">{t("meta.subtitle")}</p>
          <Link href="/decks/meta/rapports" className="mt-2 inline-block text-sm text-cyan underline-offset-2 hover:underline">
            {t("reports.link")} →
          </Link>
        </div>
        <DecksTabs current="meta" />
      </div>
      <MetaDeckList decks={decks} precons={precons} sort={query.sort} filter={filter} facets={facets} pages={query.pages} hasMore={hasMore && query.pages < META_MAX_PAGES} />
    </div>
  );
}
