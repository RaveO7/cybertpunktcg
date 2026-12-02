// Pages carrefour du catalogue public : cartes d'une extension, d'une affiliation, d'un illustrateur ou
// d'une couleur, dans chaque langue. Rendu serveur, sans JS requis.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { CardHubLinks, hubLabel, hubPath } from "@/components/public-site/CardHubLinks";
import { CardTypeSections, typeGroups } from "@/components/public-site/CardTypeSections";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { JsonLd } from "@/components/site/JsonLd";
import { loadPublicCards, loadPublicCardsByLocale } from "@/lib/seo/catalog-data";
import { CARD_TYPES, cardLabels, type CardLabels } from "@/lib/seo/card-labels";
import { cardHubs, findCardHub, hubIndexableLocales, HUB_ROUTES, type CardHub, type HubKind } from "@/lib/seo/card-hubs";
import { pageMetadata } from "@/lib/seo/metadata";
import type { PublicCard } from "@/lib/seo/public-catalog";
import { itemListLd } from "@/lib/seo/structured-data";
import { CARD_TEXT_LOCALE } from "@/i18n/cards";
import { INTERNATIONAL_LOCALE, type Locale } from "@/i18n/config";
import { localizedPath } from "@/i18n/paths";
import { translatorFor } from "@/i18n/server";

/** Noms de cartes repris dans la description d'une page carrefour. */
const DESCRIPTION_NAMES = 4;
/** Cartes les plus chères citées dans l'introduction. */
const TOP_CARDS = 3;
/** Légendes citées dans l'introduction d'une affiliation ou d'une couleur. */
const DETAIL_LEGENDS = 6;

type Translator = Awaited<ReturnType<typeof translatorFor<"cardHub">>>;

function hubTitle(t: Translator, hub: CardHub, labels: CardLabels): string {
  return hub.kind === "color" ? t("title.color", { color: hub.label }) : t(`title.${hub.kind}`, { name: hubLabel(hub, labels) });
}

export async function hubStaticParams(kind: HubKind) {
  return cardHubs(await loadPublicCards(INTERNATIONAL_LOCALE), kind).map((hub) => ({ slug: hub.slug }));
}

export async function hubMetadata(locale: Locale, kind: HubKind, slug: string): Promise<Metadata> {
  const [t, labels, cards] = await Promise.all([translatorFor(locale, "cardHub"), cardLabels(locale), loadPublicCards(locale)]);
  const hub = findCardHub(cards, kind, slug);
  if (!hub) return { robots: { index: false, follow: false } };
  const title = hubTitle(t, hub, labels);
  const names = hub.cards.slice(0, DESCRIPTION_NAMES).map((card) => card.name).join(", ");
  const indexedLocales = hubIndexableLocales(hub, await loadPublicCardsByLocale());
  return pageMetadata({
    locale,
    page: { key: HUB_ROUTES[kind], params: { slug } },
    // Le titre d'une page personnage nomme déjà le jeu (« Goro Takemura — toutes ses cartes Cyberpunk TCG »).
    title: kind === "character" ? title : t("metaTitle", { title }),
    description: t("metaDescription", { title, count: hub.cards.length, names }),
    noindex: !indexedLocales.includes(locale),
    indexedLocales,
  });
}

/** Prix des cartes d'une page : celui de l'impression de l'extension pour une page d'extension (Beta et Retail n'ont pas la même cote). */
function priced(hub: CardHub) {
  const price = (card: PublicCard) =>
    hub.kind === "set"
      ? card.printings.find((printing) => printing.language === CARD_TEXT_LOCALE && printing.setName === hub.label && printing.marketPrice)?.marketPrice
      : card.marketPrice;
  return hub.cards.flatMap((card) => {
    const value = price(card);
    return value ? [{ card, value: Number(value) }] : [];
  });
}

/** Texte d'introduction : nombre de cartes, répartition par type et par couleur, fourchette de prix. */
async function hubIntro(locale: Locale, hub: CardHub, labels: CardLabels): Promise<string[]> {
  const [t, format] = await Promise.all([getTranslations({ locale, namespace: "cardHub" }), getFormatter({ locale })]);
  const sentences = [t(`intro.${hub.kind}`, { count: hub.cards.length, name: hubLabel(hub, labels) })];

  const types = CARD_TYPES.map((type) => ({ type, count: hub.cards.filter((card) => card.cardType === type).length })).filter((entry) => entry.count > 0);
  if (types.length > 0) {
    const list = types.map(({ type, count }) => t("typeCount", { count, type: labels.type(type) ?? type, typePlural: labels.typePlural(type) }));
    sentences.push(t("types", { types: format.list(list, { type: "conjunction" }) }));
  }

  if (hub.kind !== "color") {
    const colors = new Map<string, number>();
    for (const card of hub.cards) if (card.color) colors.set(card.color, (colors.get(card.color) ?? 0) + 1);
    if (colors.size > 0) {
      const list = [...colors].sort((a, b) => b[1] - a[1]).map(([color, count]) => `${labels.color(color)} (${count})`);
      sentences.push(t("colors", { colors: format.list(list, { type: "conjunction" }) }));
    }
  }

  const list = (items: string[]) => format.list(items, { type: "conjunction" });
  const detail = hubDetail(hub);
  if (detail.length > 0) sentences.push(t(`detail.${hub.kind}`, { count: detail.length, items: list(detail) }));

  const costs = hub.cards.flatMap((card) => (card.cost === null ? [] : [card.cost]));
  if (costs.length >= 2 && Math.min(...costs) < Math.max(...costs)) {
    const average = costs.reduce((sum, cost) => sum + cost, 0) / costs.length;
    sentences.push(t("costRange", { min: Math.min(...costs), max: Math.max(...costs), average: format.number(average, { maximumFractionDigits: 1 }) }));
  }

  const prices = priced(hub).sort((a, b) => b.value - a.value);
  const euros = (value: number) => format.number(value, { style: "currency", currency: "EUR" });
  if (prices.length >= 2) {
    const [high, low] = [prices[0], prices[prices.length - 1]];
    sentences.push(t("priceRange", { low: euros(low.value), lowName: low.card.name, high: euros(high.value), highName: high.card.name }));
  }
  if (prices.length > TOP_CARDS) {
    sentences.push(t("topCards", { cards: list(prices.slice(0, TOP_CARDS).map(({ card, value }) => `${card.name} (${euros(value)})`)) }));
  }
  return sentences;
}

/**
 * Précision propre à chaque type de page, pour que deux pages aux cartes proches (extension Beta et
 * Retail) ne se ressemblent pas : raretés de l'extension, extensions de l'illustrateur ou du personnage,
 * Légendes de l'affiliation ou de la couleur.
 */
function hubDetail(hub: CardHub): string[] {
  const counted = (values: string[]) => {
    const counts = new Map<string, number>();
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).map(([value, count]) => `${value} (${count})`);
  };
  switch (hub.kind) {
    case "set":
      return counted(
        hub.cards.flatMap((card) =>
          card.printings.flatMap((printing) => (printing.language === CARD_TEXT_LOCALE && printing.setName === hub.label && printing.rarity ? [printing.rarity] : [])),
        ),
      );
    case "artist":
      return [...new Set(hub.cards.flatMap((card) => card.printings.filter((printing) => printing.artist === hub.label).map((printing) => printing.setName)))];
    case "character":
      return [...new Set(hub.cards.flatMap((card) => card.printings.filter((printing) => printing.language === CARD_TEXT_LOCALE).map((printing) => printing.setName)))];
    case "affiliation":
    case "color":
      return hub.cards.filter((card) => card.cardType === "Legend").map((card) => card.name).slice(0, DETAIL_LEGENDS);
  }
}

export async function CardHubPage({ locale, kind, slug }: { locale: Locale; kind: HubKind; slug: string }) {
  const [t, tNav, tCatalog, labels, cards] = await Promise.all([
    translatorFor(locale, "cardHub"),
    getTranslations({ locale, namespace: "nav" }),
    getTranslations({ locale, namespace: "catalog" }),
    cardLabels(locale),
    loadPublicCards(locale),
  ]);
  const hub = findCardHub(cards, kind, slug);
  if (!hub) notFound();
  const title = hubTitle(t, hub, labels);
  const intro = await hubIntro(locale, hub, labels);

  return (
    <div className="flex flex-col">
      <Breadcrumbs
        locale={locale}
        items={[
          { name: tNav("cards"), path: localizedPath("cards", locale) },
          { name: title, path: hubPath(kind, slug, locale) },
        ]}
      />
      <JsonLd data={[itemListLd(hub.cards.map((card) => ({ name: card.name, path: localizedPath("card", locale, { slug: card.slug }) })))]} />
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-5">
        <header className="flex max-w-3xl min-w-0 flex-col gap-2">
          <h1 className="font-display text-2xl font-bold uppercase tracking-wide text-yellow sm:text-3xl">{title}</h1>
          <p className="text-sm leading-6 text-muted">{intro.join(" ")}</p>
        </header>
        <CardTypeSections locale={locale} groups={typeGroups(hub.cards, labels, tCatalog("other"))} />
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-lg uppercase tracking-wide text-yellow">{t("browse")}</h2>
          <CardHubLinks locale={locale} kind={kind} hubs={cardHubs(cards, kind)} labels={labels} title={t(`browseKind.${kind}`)} current={slug} />
        </section>
      </div>
    </div>
  );
}
