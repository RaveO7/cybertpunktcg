// Questions de la FAQ officielle (en anglais, version qui fait foi), mots-clés entre crochets mis en avant.
// Partagé par la fiche publique d'une carte et la fiche de jeu du mode Play.

import { Fragment } from "react";
import { faqSegments, type FaqEntry } from "@/lib/rules-faq/card-faq";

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

export function FaqList({ entries }: { entries: FaqEntry[] }) {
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
