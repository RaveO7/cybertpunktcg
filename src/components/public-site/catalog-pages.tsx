// Liste publique des cartes, dans chaque langue (/cartes, /en/cards, /de/karten…). Rendu serveur, sans JS requis.

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CardHubLinks } from "@/components/public-site/CardHubLinks";
import { CardTypeSections, sectionId, typeGroups } from "@/components/public-site/CardTypeSections";
import { TrackCardLink } from "@/components/public-site/TrackCardLink";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { JsonLd } from "@/components/site/JsonLd";
import { loadPublicCards } from "@/lib/seo/catalog-data";
import { cardLabels } from "@/lib/seo/card-labels";
import { allCardHubs, HUB_KINDS } from "@/lib/seo/card-hubs";
import { pageMetadata } from "@/lib/seo/metadata";
import { itemListLd } from "@/lib/seo/structured-data";
import { RELEASED_SET_NAME } from "@/lib/reference-data";
import type { Locale } from "@/i18n/config";
import { localizedPath } from "@/i18n/paths";
import { translatorFor } from "@/i18n/server";

export const actionClass = "inline-flex h-11 items-center border border-cyan px-4 text-sm text-cyan hover:bg-cyan/10";

export async function catalogMetadata(locale: Locale): Promise<Metadata> {
  const [t, cards] = await Promise.all([translatorFor(locale, "catalog"), loadPublicCards(locale)]);
  return pageMetadata({ locale, page: { key: "cards" }, title: t("metaTitle", { set: RELEASED_SET_NAME }), description: t("metaDescription", { count: cards.length }) });
}

/**
 * Liste de toutes les cartes, une section par type : relie chaque fiche à deux clics de l'accueil
 * (lien du pied de page). Pas de filtres en query : une seule URL à indexer. Les regroupements
 * (extension, affiliation, illustrateur, couleur) ont leurs propres pages, listées en bas.
 */
export async function CatalogPage({ locale }: { locale: Locale }) {
  const [t, tNav, tHub, labels, cards] = await Promise.all([
    getTranslations({ locale, namespace: "catalog" }),
    getTranslations({ locale, namespace: "nav" }),
    getTranslations({ locale, namespace: "cardHub" }),
    cardLabels(locale),
    loadPublicCards(locale),
  ]);
  const groups = typeGroups(cards, labels, t("other"));
  const hubs = allCardHubs(cards);

  return (
    <div className="flex flex-col">
      <Breadcrumbs locale={locale} items={[{ name: tNav("cards"), path: localizedPath("cards", locale) }]} />
      <JsonLd data={[itemListLd(cards.map((card) => ({ name: card.name, path: localizedPath("card", locale, { slug: card.slug }) })))]} />
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-5">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex max-w-3xl min-w-0 flex-col gap-2">
            <h1 className="font-display text-2xl font-bold uppercase tracking-wide text-yellow sm:text-3xl">{t("title", { set: RELEASED_SET_NAME })}</h1>
            <p className="text-sm leading-6 text-muted">{t("intro", { count: cards.length })}</p>
          </div>
          <TrackCardLink label={t("track")} className={actionClass} />
        </header>
        <nav aria-label={t("sections")}>
          <ul className="flex flex-wrap gap-2 text-sm">
            {groups.map((group) => (
              <li key={group.label}>
                <a href={`#${sectionId(group.label)}`} className="inline-flex items-center gap-2 border border-line px-3 py-1.5 text-muted hover:border-cyan hover:text-foreground">
                  {group.label}
                  <span className="font-mono text-xs text-cyan">{group.cards.length}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <CardTypeSections locale={locale} groups={groups} />
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-lg uppercase tracking-wide text-yellow">{tHub("browse")}</h2>
          {HUB_KINDS.map((kind) => (
            <CardHubLinks key={kind} locale={locale} kind={kind} hubs={hubs[kind]} labels={labels} title={tHub(`browseKind.${kind}`)} />
          ))}
        </section>
      </div>
    </div>
  );
}
