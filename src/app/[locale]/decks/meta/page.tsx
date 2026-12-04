import { getLocale, getTranslations } from "next-intl/server";
import { DecksTabs } from "@/components/decks/DecksTabs";
import { MetaDeckList } from "@/components/decks/meta/MetaDeckList";
import { META_MAX_PAGES, metaDecksQuerySchema } from "@/lib/api-schemas";
import { listMetaDecks, META_PAGE_SIZE } from "@/lib/meta-decks/read";
import { listPreconDecks } from "@/lib/precon-decks/read";
import { prisma } from "@/lib/prisma";
import { privateMetadata } from "@/lib/seo/metadata";

// Page publique (visiteurs compris) mais non indexée : comme les autres écrans de l'application.
export const metadata = privateMetadata;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Onglet Méta : decks importés chaque jour (cf. specs/decks/meta), complétion calculée côté client. */
export default async function MetaDecksPage({ searchParams }: { searchParams: SearchParams }) {
  const [raw, locale] = await Promise.all([searchParams, getLocale()]);
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const query = metaDecksQuerySchema.parse({ sort: first(raw.sort), pages: first(raw.pages) });
  const [t, { decks, hasMore }, precons] = await Promise.all([
    getTranslations("decks"),
    listMetaDecks(prisma, query.sort, query.pages * META_PAGE_SIZE, locale),
    listPreconDecks(prisma, locale),
  ]);
  return (
    <div className="flex min-w-0 flex-col">
      <div className="mx-auto flex w-full min-w-0 max-w-[1100px] flex-col gap-3 px-3 pt-4 sm:px-4 sm:pt-6">
        <div>
          <h1 className="text-2xl text-yellow sm:text-4xl">{t("meta.title")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">{t("meta.subtitle")}</p>
        </div>
        <DecksTabs current="meta" />
      </div>
      <MetaDeckList decks={decks} precons={precons} sort={query.sort} pages={query.pages} hasMore={hasMore && query.pages < META_MAX_PAGES} />
    </div>
  );
}
