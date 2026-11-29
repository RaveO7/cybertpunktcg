// Questions de la FAQ officielle sur une carte : réponses de l'éditeur, en anglais (version qui fait foi),
// affichées en clair pour répondre aux recherches de règles précises. D'abord les questions propres à la
// carte, puis les questions générales sur les mots-clés de son texte.

import { getFormatter, getTranslations } from "next-intl/server";
import { Fragment } from "react";
import { cardFaq, cardFaqUpdatedAt, faqSegments, gameFaqFor, RULES_FAQ_URL, type FaqEntry } from "@/lib/rules-faq/card-faq";
import { loadPublicCards } from "@/lib/seo/catalog-data";
import { CARD_TEXT_LOCALE } from "@/i18n/cards";
import type { Locale } from "@/i18n/config";

function FaqText({ text }: { text: string }) {
  return (
    <>
      {faqSegments(text).map((segment, index) =>
        segment.kind === "keyword" ? (
          <strong key={index} className="text-foreground">
            {segment.text}
          </strong>
        ) : (
          <Fragment key={index}>{segment.text}</Fragment>
        ),
      )}
    </>
  );
}

function FaqList({ entries }: { entries: FaqEntry[] }) {
  return (
    <dl className="flex max-w-3xl flex-col gap-3">
      {entries.map((entry, index) => (
        <div key={index} className="border-l-2 border-cyan/60 pl-3">
          <dt lang="en" className="text-sm text-foreground">
            <FaqText text={entry.question} />
          </dt>
          <dd lang="en" className="mt-1 text-sm text-muted">
            <FaqText text={entry.answer} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export async function CardFaq({ locale, slug }: { locale: Locale; slug: string }) {
  // Mots-clés lus dans le texte anglais : celui des impressions d'une autre langue les traduit.
  const english = (await loadPublicCards(CARD_TEXT_LOCALE)).find((card) => card.slug === slug);
  const own = cardFaq(slug);
  const general = gameFaqFor(english?.rulesText ?? null);
  if (own.length === 0 && general.length === 0) return null;
  const [t, format] = await Promise.all([getTranslations({ locale, namespace: "card" }), getFormatter({ locale })]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-lg uppercase tracking-wide text-yellow">{t("faq")}</h2>
      <p className="text-xs text-muted">{t("faqEnglish")}</p>
      {own.length > 0 ? <FaqList entries={own} /> : null}
      {general.length > 0 ? (
        <>
          <h3 className="hud-label mt-2">{t("faqKeywords")}</h3>
          <FaqList entries={general} />
        </>
      ) : null}
      <p className="text-xs text-muted">
        {t("faqSource", { date: format.dateTime(new Date(cardFaqUpdatedAt), { dateStyle: "long" }) })}{" "}
        <a href={RULES_FAQ_URL} className="text-cyan underline-offset-2 hover:underline" rel="noopener" target="_blank">
          {t("faqSourceLink")}
        </a>
      </p>
    </section>
  );
}
