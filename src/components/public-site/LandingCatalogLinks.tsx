// Section « Explorer le catalogue » de l'accueil : liens vers les pages carrefour (couleurs, extensions,
// affiliations, personnages). L'accueil n'avait qu'une dizaine de liens internes : Google l'explorait sans
// l'indexer et découvrait mal les pages carrefour (Search Console, déc. 2026).

import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CardHubLinks } from "@/components/public-site/CardHubLinks";
import { loadPublicCardsByLocale } from "@/lib/seo/catalog-data";
import { cardLabels } from "@/lib/seo/card-labels";
import { allCardHubs, hubIndexableLocales, type HubKind } from "@/lib/seo/card-hubs";
import type { PublicCard } from "@/lib/seo/public-catalog";
import type { Locale } from "@/i18n/config";
import { localizedPath } from "@/i18n/paths";

/** Pages listées par type, les plus fournies d'abord (toutes les couleurs). */
const LIMITS = { color: Infinity, set: 6, affiliation: 12, character: 16 } as const satisfies Partial<Record<HubKind, number>>;
const KINDS = Object.keys(LIMITS) as (keyof typeof LIMITS)[];

export async function LandingCatalogLinks({ locale, cards, index }: { locale: Locale; cards: PublicCard[]; index: string }) {
  const [t, tHub, labels, byLocale] = await Promise.all([
    getTranslations({ locale, namespace: "landing" }),
    getTranslations({ locale, namespace: "cardHub" }),
    cardLabels(locale),
    loadPublicCardsByLocale(),
  ]);
  const hubs = allCardHubs(cards);
  return (
    <section className="relative border-t border-line py-16">
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-3 sm:px-4">
        <div className="flex flex-col gap-3">
          <p className="cp-index">
            {index}
            {t("exploreLabel")}
          </p>
          <h2 className="font-display text-3xl font-bold uppercase tracking-wide text-yellow sm:text-4xl">{t("exploreTitle")}</h2>
          <p className="max-w-2xl text-sm text-muted">{t("exploreBody", { count: cards.length })}</p>
        </div>
        {KINDS.map((kind) => (
          <CardHubLinks
            key={kind}
            locale={locale}
            kind={kind}
            // Personnage sans texte traduit dans cette langue : page non indexée, pas de lien depuis l'accueil.
            hubs={hubs[kind].filter((hub) => hubIndexableLocales(hub, byLocale).includes(locale)).slice(0, LIMITS[kind])}
            labels={labels}
            title={tHub(`browseKind.${kind}`)}
          />
        ))}
        <Link href={localizedPath("cards", locale)} className="self-start text-sm text-cyan underline-offset-4 hover:underline">
          {t("exploreAll")}
        </Link>
      </div>
    </section>
  );
}
