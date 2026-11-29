// Présentation rédigée d'une fiche de carte, tirée uniquement de ses données (type, impressions, prix) :
// du texte propre à chaque carte, lisible par les visiteurs comme par les moteurs.

import { getFormatter, getTranslations } from "next-intl/server";
import type { CardLabels } from "@/lib/seo/card-labels";
import type { PublicCard } from "@/lib/seo/public-catalog";
import type { Locale } from "@/i18n/config";

function distinct(values: (string | null)[]): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

export async function CardAbout({ locale, card, labels }: { locale: Locale; card: PublicCard; labels: CardLabels }) {
  const [t, format] = await Promise.all([getTranslations({ locale, namespace: "card" }), getFormatter({ locale })]);
  const list = (values: string[]) => format.list(values, { type: "conjunction" });
  const euros = (value: number) => format.number(value, { style: "currency", currency: "EUR" });

  const type = labels.type(card.cardType);
  const color = labels.color(card.color);
  const sentences: string[] = [];
  if (type) sentences.push(color ? t("aboutIntroColor", { name: card.name, type, color }) : t("aboutIntro", { name: card.name, type }));
  if (card.englishName !== card.name) sentences.push(t("aboutEnglishName", { english: card.englishName }));
  if (!card.legal) sentences.push(t("aboutNotLegal"));

  const sets = distinct(card.printings.map((printing) => printing.setName));
  if (sets.length > 0) sentences.push(t("aboutPrintings", { count: card.printings.length, sets: list(sets) }));
  const rarities = distinct(card.printings.map((printing) => printing.rarity));
  if (rarities.length > 0) sentences.push(t("aboutRarities", { count: rarities.length, rarities: list(rarities) }));
  const artists = distinct(card.printings.map((printing) => printing.artist));
  if (artists.length > 0) sentences.push(t("aboutArtists", { count: artists.length, artists: list(artists) }));

  const priced = card.printings.flatMap((printing) => (printing.marketPrice ? [{ setName: printing.setName, value: Number(printing.marketPrice) }] : []));
  const low = priced.reduce<(typeof priced)[number] | null>((min, entry) => (min === null || entry.value < min.value ? entry : min), null);
  const high = priced.reduce<(typeof priced)[number] | null>((max, entry) => (max === null || entry.value > max.value ? entry : max), null);
  if (low && high && high.value > low.value) {
    sentences.push(t("aboutPriceRange", { low: euros(low.value), lowSet: low.setName, high: euros(high.value), highSet: high.setName }));
  } else if (card.marketPrice) {
    sentences.push(t("aboutPrice", { price: euros(Number(card.marketPrice)) }));
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-lg uppercase tracking-wide text-yellow">{t("about")}</h2>
      <p className="max-w-3xl text-sm leading-6 text-muted">{sentences.join(" ")}</p>
    </section>
  );
}
