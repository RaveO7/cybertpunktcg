// Questions de la FAQ officielle sur une carte : réponses de l'éditeur, en anglais (version qui fait foi),
// affichées en clair pour répondre aux recherches de règles précises.

import { getFormatter, getTranslations } from "next-intl/server";
import { Fragment } from "react";
import { cardFaq, cardFaqUpdatedAt, faqSegments, RULES_FAQ_URL } from "@/lib/rules-faq/card-faq";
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

export async function CardFaq({ locale, slug }: { locale: Locale; slug: string }) {
  const entries = cardFaq(slug);
  if (entries.length === 0) return null;
  const [t, format] = await Promise.all([getTranslations({ locale, namespace: "card" }), getFormatter({ locale })]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-lg uppercase tracking-wide text-yellow">{t("faq")}</h2>
      <p className="text-xs text-muted">{t("faqEnglish")}</p>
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
      <p className="text-xs text-muted">
        {t("faqSource", { date: format.dateTime(new Date(cardFaqUpdatedAt), { dateStyle: "long" }) })}{" "}
        <a href={RULES_FAQ_URL} className="text-cyan underline-offset-2 hover:underline" rel="noopener" target="_blank">
          {t("faqSourceLink")}
        </a>
      </p>
    </section>
  );
}
