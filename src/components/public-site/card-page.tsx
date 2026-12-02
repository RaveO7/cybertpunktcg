// Fiche publique d'une carte, dans chaque langue (/cartes/x, /en/cards/x, /de/karten/x…). Rendu serveur, sans JS requis.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Fragment, type ReactNode } from "react";
import { CardImage } from "@/components/CardImage";
import { CardAbout } from "@/components/public-site/CardAbout";
import { CardFaq } from "@/components/public-site/CardFaq";
import { hubPath } from "@/components/public-site/CardHubLinks";
import { CardPriceHistory } from "@/components/public-site/CardPriceHistory";
import { tileCard } from "@/components/public-site/CardTypeSections";
import { CatalogCardTile } from "@/components/public-site/CatalogCardTile";
import { actionClass } from "@/components/public-site/catalog-pages";
import { TrackCardLink } from "@/components/public-site/TrackCardLink";
import { Breadcrumbs } from "@/components/site/Breadcrumbs";
import { JsonLd } from "@/components/site/JsonLd";
import { priceTrend } from "@/lib/price-history";
import { cardIndexableLocales, latestPriceDate, loadPublicCards, loadPublicPriceHistory } from "@/lib/seo/catalog-data";
import { cardCharacters, sameCharacterCards } from "@/lib/seo/card-characters";
import { allCardHubs, hubSlug, hubsOfCard, nearestInHub, type CardHub } from "@/lib/seo/card-hubs";
import { cardLabels, type CardLabels } from "@/lib/seo/card-labels";
import { plainRules } from "@/lib/seo/card-rules-text";
import { pageMetadata, TITLE_MAX } from "@/lib/seo/metadata";
import { cardWithNeighbours, type PublicCard } from "@/lib/seo/public-catalog";
import { cardLd } from "@/lib/seo/structured-data";
import type { Locale } from "@/i18n/config";
import { localizedPath } from "@/i18n/paths";
import { formatterFor, translatorFor } from "@/i18n/server";

const IMAGE = { width: 733, height: 1024 };
/** Grilles « même couleur / même affiliation » de la fiche : 3 colonnes, 6 dès sm. */
const RELATED_GRID_SIZES = "(min-width: 1024px) 155px, (min-width: 640px) calc((100vw - 92px) / 6), calc((100vw - 56px) / 3)";
/** Image de la fiche : 320 px au plus, toute la largeur moins px-4 en dessous. */
const CARD_IMAGE_SIZES = "(min-width: 352px) 320px, calc(100vw - 32px)";
/** Cartes montrées par regroupement voisin, et nombre d'affiliations montrées. */
const RELATED_CARDS = 6;
const RELATED_AFFILIATIONS = 2;

const linkClass = "text-cyan underline-offset-2 hover:underline";

/** Texte de règles : les mots-clés entre accolades ({Call}, {Go Solo}) en gras. */
function RulesText({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, lineIndex) => (
        <p key={lineIndex} className="mt-1 first:mt-0">
          {line.split(/(\{[^}]+\})/).map((part, index) =>
            /^\{[^}]+\}$/.test(part) ? (
              <strong key={index} className="text-foreground">
                {part.slice(1, -1)}
              </strong>
            ) : (
              <Fragment key={index}>{part}</Fragment>
            ),
          )}
        </p>
      ))}
    </>
  );
}

/** « Légende (Rouge), coût 3, puissance 5, RAM 2 » : résumé d'une carte pour sa description. */
function cardFacts(card: PublicCard, labels: CardLabels, stat: { cost: (value: number) => string; power: (value: number) => string }) {
  // « Légende (Rouge) » : évite l'accord de l'adjectif de couleur avec le type.
  const color = labels.color(card.color);
  const kind = [labels.type(card.cardType), color ? `(${color})` : null].filter(Boolean).join(" ");
  const stats = [
    card.cost !== null ? stat.cost(card.cost) : null,
    card.power !== null ? stat.power(card.power) : null,
    card.ram !== null ? `RAM ${card.ram}` : null,
  ].filter(Boolean);
  return [kind, ...stats].filter(Boolean).join(", ");
}

/** À partir de ce prix (euros), le titre montre la cote : c'est elle qui fait cliquer sur une carte chère. */
export const PRICE_IN_TITLE_MIN = 10;

/**
 * Titre le plus riche qui tient en entier : avec la cote si la carte vaut au moins `PRICE_IN_TITLE_MIN`
 * (`price` déjà formaté, sans centimes), puis avec le nom anglais s'il diffère, sinon avec « prix et
 * règles », puis « prix » seul ; un nom très long se replie sur « Nom — Cyberpunk TCG » plutôt que
 * d'être coupé. Sans suffixe de marque : la place va aux mots cherchés.
 */
export function cardTitle(
  card: Pick<PublicCard, "name" | "englishName">,
  t: Awaited<ReturnType<typeof translatorFor<"card">>>,
  price: string | null,
) {
  const candidates = [
    ...(price ? [t("metaTitlePrice", { name: card.name, price })] : []),
    card.englishName !== card.name ? t("metaTitleWithEnglish", { name: card.name, english: card.englishName }) : t("metaTitle", { name: card.name }),
    t("metaTitleMid", { name: card.name }),
  ];
  return candidates.find((title) => title.length <= TITLE_MAX) ?? t("metaTitleShort", { name: card.name });
}

export async function cardStaticParams() {
  return (await loadPublicCards("en")).map((card) => ({ slug: card.slug }));
}

/**
 * Titre avec le nom anglais quand la page en a un autre (les joueurs cherchent souvent le nom anglais),
 * prix dans la description. Fiche non traduite : noindex (doublon de la version anglaise), et les
 * versions traduites ne déclarent qu'entre elles leurs alternatives linguistiques.
 */
export async function cardMetadata(locale: Locale, slug: string): Promise<Metadata> {
  const card = (await loadPublicCards(locale)).find((entry) => entry.slug === slug);
  if (!card) return { robots: { index: false, follow: false } };
  const [t, labels, indexedLocales] = await Promise.all([translatorFor(locale, "card"), cardLabels(locale), cardIndexableLocales(slug)]);
  const image = card.image
    ? { url: card.image, width: IMAGE.width, height: IMAGE.height, alt: t("imageAlt", { name: card.name }) }
    : undefined;
  const facts = cardFacts(card, labels, {
    cost: (value) => t("factCost", { value }),
    power: (value) => t("factPower", { value }),
  });
  const formatter = formatterFor(locale);
  const price = card.marketPrice
    ? t("metaPrice", { price: formatter.number(Number(card.marketPrice), { style: "currency", currency: "EUR" }) })
    : null;
  const titlePrice =
    card.marketPrice && Number(card.marketPrice) >= PRICE_IN_TITLE_MIN
      ? formatter.number(Math.round(Number(card.marketPrice)), { style: "currency", currency: "EUR", maximumFractionDigits: 0 })
      : null;
  return pageMetadata({
    locale,
    page: { key: "card", params: { slug } },
    title: cardTitle(card, t, titlePrice),
    absoluteTitle: true,
    description: t("metaDescription", { name: card.name, facts, details: [price, card.legal ? null : t("metaNotLegal"), plainRules(card.rulesText)].filter(Boolean).join(" ") }),
    image,
    type: "article",
    noindex: !card.translated,
    indexedLocales,
  });
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="flex flex-col gap-0.5 border border-line px-3 py-2">
      <dt className="hud-label">{label}</dt>
      <dd className="font-display text-lg text-foreground">{value}</dd>
    </div>
  );
}

/** Lien vers une page carrefour si elle existe, sinon le texte seul. */
function HubLink({ hub, locale, children }: { hub: CardHub | undefined; locale: Locale; children: ReactNode }) {
  return hub ? (
    <Link href={hubPath(hub.kind, hub.slug, locale)} className={linkClass}>
      {children}
    </Link>
  ) : (
    <>{children}</>
  );
}

/** Grille de cartes voisines (même couleur, même affiliation) et lien vers leur page carrefour. */
function RelatedCards({ title, cards, locale, imageAlt, more }: { title: string; cards: PublicCard[]; locale: Locale; imageAlt: (name: string) => string; more: ReactNode }) {
  if (cards.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-lg uppercase tracking-wide text-yellow">{title}</h2>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {cards.map((other) => (
          <CatalogCardTile key={other.slug} card={tileCard(other, locale, imageAlt(other.name))} sizes={RELATED_GRID_SIZES} />
        ))}
      </ul>
      {more}
    </section>
  );
}

export async function CardPage({ locale, slug }: { locale: Locale; slug: string }) {
  const [cards, priceDate] = await Promise.all([loadPublicCards(locale), latestPriceDate()]);
  const found = cardWithNeighbours(cards, slug);
  if (!found) notFound();
  const { card, previous, next, sameColor } = found;
  const [t, tNav, labels, format, history] = await Promise.all([
    getTranslations({ locale, namespace: "card" }),
    getTranslations({ locale, namespace: "nav" }),
    cardLabels(locale),
    getFormatter({ locale }),
    card.pricePrintingId ? loadPublicPriceHistory(card.pricePrintingId) : Promise.resolve([]),
  ]);
  const color = labels.color(card.color);
  const formatPrice = (value: string) => format.number(Number(value), { style: "currency", currency: "EUR" });
  const imageAlt = (name: string) => t("imageAlt", { name });
  const trend = priceTrend(history);
  const tracked = card.printings.find((printing) => printing.id === card.pricePrintingId) ?? null;

  const hubs = allCardHubs(cards);
  const hubBySlug = (list: CardHub[]) => new Map(list.map((hub) => [hub.slug, hub]));
  const setHubs = hubBySlug(hubs.set);
  const artistHubs = hubBySlug(hubs.artist);
  const affiliationHubs = hubBySlug(hubs.affiliation);
  const colorHub = hubsOfCard(hubs, card, "color")[0];
  const relatedAffiliations = hubsOfCard(hubs, card, "affiliation").slice(0, RELATED_AFFILIATIONS);
  const characterCards = sameCharacterCards(cards, card, RELATED_CARDS);
  const characters = cardCharacters(card.name);
  const characterHubs = hubsOfCard(hubs, card, "character");
  const characterLinks =
    characterHubs.length > 0 ? (
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {characterHubs.map((hub) => (
          <Link key={hub.slug} href={hubPath(hub.kind, hub.slug, locale)} className={linkClass}>
            {t("allCharacterCards", { name: hub.label })} →
          </Link>
        ))}
      </p>
    ) : null;

  return (
    <div className="flex flex-col">
      <Breadcrumbs
        locale={locale}
        items={[
          { name: tNav("cards"), path: localizedPath("cards", locale) },
          { name: card.name, path: localizedPath("card", locale, { slug }) },
        ]}
      />
      <JsonLd
        data={[cardLd({ name: card.name, slug: card.slug, description: plainRules(card.rulesText), image: card.image, artist: card.artist, printingPrices: card.printings.map((printing) => printing.marketPrice) }, locale)]}
      />
      <article className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-5">
        <div className="grid gap-6 md:grid-cols-[minmax(0,320px)_1fr]">
          {card.image ? (
            // Composant client : préchargée depuis une autre page, cette page ne télécharge pas son image.
            <CardImage
              originalWidth={IMAGE.width}
              sizes={CARD_IMAGE_SIZES}
              src={card.image}
              alt={t("imageAlt", { name: card.name })}
              width={IMAGE.width}
              height={IMAGE.height}
              fetchPriority="high"
              className="mx-auto h-auto w-full max-w-[320px] border border-line"
            />
          ) : null}
          <div className="flex min-w-0 flex-col gap-4">
            <header className="flex flex-col gap-1">
              <p className="font-mono text-xs tracking-[0.18em] text-cyan">
                {labels.type(card.cardType)}
                {labels.type(card.cardType) && color ? " · " : null}
                {color ? (
                  <HubLink hub={colorHub} locale={locale}>
                    {color}
                  </HubLink>
                ) : null}
              </p>
              <h1 className="font-display text-2xl font-bold uppercase leading-tight tracking-wide text-yellow sm:text-3xl">{card.name}</h1>
            </header>
            <dl className="grid grid-cols-3 gap-2 sm:max-w-sm">
              <Fact label={t("cost")} value={card.cost} />
              <Fact label={t("power")} value={card.power} />
              <Fact label={t("ram")} value={card.ram} />
            </dl>
            {card.rulesText ? (
              <section>
                <h2 className="hud-label">{t("rules")}</h2>
                <div className="mt-1 text-sm text-muted">
                  <RulesText text={card.rulesText} />
                </div>
              </section>
            ) : null}
            {card.flavorText ? (
              <section>
                <h2 className="hud-label">{t("flavor")}</h2>
                <p className="mt-1 text-sm italic text-muted">{card.flavorText}</p>
              </section>
            ) : null}
            {!card.translated ? <p className="text-xs text-muted">{t("untranslated")}</p> : null}
            {card.tags.length || card.keywords.length ? (
              <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {card.tags.length ? (
                  <div>
                    <dt className="hud-label">{t("tags")}</dt>
                    <dd>
                      {card.tags.map((tag, index) => (
                        <Fragment key={tag}>
                          {index > 0 ? ", " : null}
                          <HubLink hub={affiliationHubs.get(hubSlug(tag))} locale={locale}>
                            {tag}
                          </HubLink>
                        </Fragment>
                      ))}
                    </dd>
                  </div>
                ) : null}
                {card.keywords.length ? (
                  <div>
                    <dt className="hud-label">{t("keywords")}</dt>
                    <dd>{card.keywords.join(", ")}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            {card.marketPrice ? (
              <section className="border border-line p-3">
                <h2 className="hud-label">{t("marketPrice")}</h2>
                <p className="font-display text-2xl text-yellow">{formatPrice(card.marketPrice)}</p>
                {priceDate ? (
                  <p className="text-xs text-muted">{t("priceAsOf", { date: format.dateTime(new Date(priceDate), { dateStyle: "long" }) })}</p>
                ) : null}
              </section>
            ) : null}
            <div className="flex flex-wrap gap-3">
              <TrackCardLink printingId={card.mainPrintingId} label={t("addToCollection")} className={actionClass} />
              <Link href={localizedPath("cards", locale)} className="inline-flex h-11 items-center border border-line px-4 text-sm text-muted hover:border-cyan hover:text-foreground">
                {t("backToList")}
              </Link>
            </div>
          </div>
        </div>

        <CardAbout locale={locale} card={card} labels={labels} />

        <CardFaq locale={locale} slug={card.slug} />

        {trend ? <CardPriceHistory locale={locale} name={card.name} trend={trend} printing={tracked} /> : null}

        <section className="flex flex-col gap-2">
          <h2 className="font-display text-lg uppercase tracking-wide text-yellow">{t("printings")}</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="py-2 pr-3 font-normal">{t("set")}</th>
                  <th className="py-2 pr-3 font-normal">{t("number")}</th>
                  <th className="py-2 pr-3 font-normal">{t("rarity")}</th>
                  <th className="py-2 pr-3 font-normal">{t("language")}</th>
                  <th className="py-2 pr-3 font-normal">{t("artist")}</th>
                  <th className="py-2 text-right font-normal">{t("price")}</th>
                </tr>
              </thead>
              <tbody>
                {card.printings.map((printing) => (
                  <tr key={printing.id} className="border-b border-line/60">
                    <td className="py-2 pr-3">
                      <HubLink hub={setHubs.get(hubSlug(printing.setName))} locale={locale}>
                        {printing.setName}
                      </HubLink>
                    </td>
                    <td className="py-2 pr-3 font-mono">{printing.collectorNumber}</td>
                    <td className="py-2 pr-3">{printing.rarity ?? "—"}</td>
                    <td className="py-2 pr-3 uppercase">{printing.language}</td>
                    <td className="py-2 pr-3">
                      {printing.artist ? (
                        <HubLink hub={artistHubs.get(hubSlug(printing.artist))} locale={locale}>
                          {printing.artist}
                        </HubLink>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2 text-right font-mono">{printing.marketPrice ? formatPrice(printing.marketPrice) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <nav className="flex flex-wrap justify-between gap-3 text-sm" aria-label={`${t("previous")} / ${t("next")}`}>
          {previous ? (
            <Link href={localizedPath("card", locale, { slug: previous.slug })} rel="prev" className="text-cyan underline">
              ← {t("previous")} : {previous.name}
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link href={localizedPath("card", locale, { slug: next.slug })} rel="next" className="text-cyan underline">
              {t("next")} : {next.name} →
            </Link>
          ) : null}
        </nav>

        <RelatedCards
          title={t("sameCharacter", { name: (characters.length ? characters : cardCharacters(card.englishName)).join(" & ") })}
          cards={characterCards}
          locale={locale}
          imageAlt={imageAlt}
          more={characterLinks}
        />
        {/* Personnage d'une seule carte : pas de grille, mais le lien vers sa page reste utile. */}
        {characterCards.length === 0 ? characterLinks : null}

        {relatedAffiliations.map((hub) => (
          <RelatedCards
            key={hub.slug}
            title={t("sameAffiliation", { tag: hub.label })}
            cards={nearestInHub(hub, cards, card, RELATED_CARDS)}
            locale={locale}
            imageAlt={imageAlt}
            more={
              <Link href={hubPath(hub.kind, hub.slug, locale)} className={`text-sm ${linkClass}`}>
                {t("seeAll", { count: hub.cards.length })} →
              </Link>
            }
          />
        ))}

        {color ? (
          <RelatedCards
            title={t("sameColor", { color: card.color ?? "" })}
            cards={sameColor}
            locale={locale}
            imageAlt={imageAlt}
            more={
              colorHub ? (
                <Link href={hubPath(colorHub.kind, colorHub.slug, locale)} className={`text-sm ${linkClass}`}>
                  {t("seeAll", { count: colorHub.cards.length })} →
                </Link>
              ) : null
            }
          />
        ) : null}
      </article>
    </div>
  );
}
