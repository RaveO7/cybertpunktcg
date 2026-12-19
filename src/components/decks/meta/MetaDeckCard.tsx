"use client";

import { useLocale, useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { colorDotClass } from "@/components/card-color";
import { completionFilter, DeckCompletion } from "@/components/decks/DeckCompletion";
import { AppearanceStats } from "@/components/decks/meta/AppearanceStats";
import { CopyDeckButton } from "@/components/decks/meta/CopyDeckButton";
import { intlLocale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { useDisplayFormat } from "@/components/pricing/use-display-currency";
import { ownedShare } from "@/lib/deck-rules";
import type { MetaDeckDTO } from "@/lib/meta-decks/read";

export type MetaCompletion = { ownedCopies: number; totalCopies: number; missingCopies: number; missingCost: number };

/** Classements montrés directement ; les autres sont résumés (« + 3 autres classements »). */
const SHOWN_PLACEMENTS = 3;

export function MetaDeckCard({
  deck,
  completion,
  onCopy,
  product,
}: {
  deck: MetaDeckDTO;
  /** Deck préconstruit : nom du produit en titre, badge « Starter deck » au lieu du nombre de classements. */
  product?: string;
  /** null : visiteur, ou collection pas encore chargée. */
  completion: MetaCompletion | null;
  /** Absent pour un visiteur. */
  onCopy: ((deck: MetaDeckDTO) => Promise<string>) | null;
}) {
  const t = useTranslations("decks");
  const locale = useLocale();
  const fmt = useDisplayFormat();
  const title = product ?? deck.legends.map((legend) => legend.name).join(" / ");
  const share = completion ? ownedShare(completion) : null;
  const dateFormat = new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const unknownCopies = deck.unknownCards.reduce((sum, line) => sum + line.quantity, 0);
  // Titre de la carte : le nom du produit s'il y en a un, sinon les Legends.
  const LegendsTag = product ? "p" : "h2";
  const deckHref = { pathname: "/decks/meta/[id]" as const, params: { id: deck.id } };
  const kindLabel = { weekly: t("meta.kindWeekly"), tournament: t("meta.kindTournament"), season: t("meta.kindSeason"), ljd: t("meta.kindLjd") };

  return (
    <li className="group relative flex flex-col overflow-hidden border border-line bg-panel transition hover:border-cyan">
      <div className="grid grid-cols-3 gap-1.5 p-3 pb-0" aria-hidden="true" style={completionFilter(share)}>
        {deck.legends.map((legend) =>
          legend.imagePath ? (
            <CardImage key={legend.cardId} src={legend.imagePath} alt="" loading="lazy" className="aspect-[63/52] w-full rounded-md bg-black object-cover object-top" />
          ) : (
            <span key={legend.cardId} className="grid aspect-[63/52] w-full place-items-center rounded-md border border-dashed border-line text-[10px] text-muted">
              {legend.name}
            </span>
          ),
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        {product ? <h2 className="text-base font-semibold text-yellow">{product}</h2> : null}
        <div className="flex items-start justify-between gap-2">
          <LegendsTag className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm text-foreground">
            {deck.legends.map((legend) => (
              <span key={legend.cardId} className="inline-flex items-center gap-1">
                <span className={`h-2 w-2 rounded-full ${colorDotClass(legend.color)}`} aria-hidden="true" />
                {legend.name}
              </span>
            ))}
          </LegendsTag>
          <span className="flex shrink-0 flex-col items-end text-xs font-semibold text-cyan">
            {product ? t("precon.badge") : t("meta.played", { n: deck.appearanceCount })}
            {deck.averagePlacement != null ? (
              <span className="font-normal text-muted">{t("meta.average", { avg: deck.averagePlacement })}</span>
            ) : null}
          </span>
        </div>

        <ul className="flex flex-col gap-1 text-xs text-muted">
          {deck.appearances.slice(0, SHOWN_PLACEMENTS).map((appearance) => (
            <li key={`${appearance.sourceUrl}-${appearance.placement}`}>
              <a
                href={appearance.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="relative z-10 hover:text-cyan hover:underline"
              >
                <span className="font-semibold text-foreground">{t("meta.placement", { n: appearance.placement })}</span>
                {" · "}
                {kindLabel[appearance.kind]} · {appearance.name} · {dateFormat.format(new Date(appearance.date))}
                {appearance.stats ? <AppearanceStats stats={appearance.stats} /> : null}
                <span className="sr-only"> ({t("meta.source")})</span>
              </a>
            </li>
          ))}
          {deck.appearances.length > SHOWN_PLACEMENTS ? (
            <li>{t("meta.morePlacements", { n: deck.appearances.length - SHOWN_PLACEMENTS })}</li>
          ) : null}
        </ul>

        {unknownCopies > 0 ? <p className="text-xs text-yellow">{t("meta.unknownCards", { n: unknownCopies })}</p> : null}

        {completion && share != null ? (
          <div className="flex flex-col gap-1 border-t border-line/60 pt-3">
            <DeckCompletion share={share} />
            <p className="flex items-center justify-between gap-2 text-[12px]">
              <span className={`font-semibold ${completion.missingCopies === 0 ? "text-gain" : "text-yellow"}`}>
                {completion.missingCopies === 0 ? t("complete") : t("missingCount", { n: completion.missingCopies })}
              </span>
              {completion.missingCopies > 0 ? <span className="font-mono tabular-nums text-muted">{fmt.money(completion.missingCost)}</span> : null}
            </p>
          </div>
        ) : null}

        {/* Lien étiré : son ::after couvre toute la carte ; liens des classements et copie passent au-dessus (z-10). */}
        <Link
          href={deckHref}
          aria-label={t("meta.showCards", { name: title })}
          className="self-start text-xs font-semibold text-cyan group-hover:underline after:absolute after:inset-0 after:content-['']"
        >
          {t("meta.list")} →
        </Link>

        {onCopy ? <CopyDeckButton className="relative z-10 mt-auto" unknownCopies={unknownCopies} onCopy={() => onCopy(deck)} /> : null}
      </div>
    </li>
  );
}
