import { getLocale, getTranslations } from "next-intl/server";
import { CardImage } from "@/components/CardImage";
import { colorDotClass } from "@/components/card-color";
import { AppearanceStats } from "@/components/decks/meta/AppearanceStats";
import { DeckCardGallery, SIDEBOARD_GROUP, type DeckCardGroup } from "@/components/decks/meta/DeckCardGallery";
import { MetaDeckCopy } from "@/components/decks/meta/MetaDeckCopy";
import { DeckPlayArea } from "@/components/decks/play/DeckPlayArea";
import { PlayDeckButton } from "@/components/decks/play/PlayDeckButton";
import { intlLocale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { DECK_RULES } from "@/lib/deck-rules";
import { metaDeckCopy } from "@/lib/meta-decks/copy";
import type { DeckCardLine, MetaDeckDetail } from "@/lib/meta-decks/read";

/** Ordre des sections de la page d'un deck ; un type inconnu va dans « Autres cartes ». */
const TYPE_ORDER = ["Legend", "Unit", "Program", "Gear"] as const;

async function cardGroups(lines: DeckCardLine[]): Promise<DeckCardGroup[]> {
  const t = await getTranslations("catalog");
  const known = (type: string | null) => TYPE_ORDER.some((entry) => entry === type);
  return [
    ...TYPE_ORDER.map((type) => ({
      key: type,
      label: t(`typePlurals.${type}`),
      lines: lines.filter((line) => line.cardType === type),
    })),
    { key: "other", label: t("other"), lines: lines.filter((line) => !known(line.cardType)) },
  ].filter((group) => group.lines.length > 0);
}

/**
 * Page d'un deck méta ou préconstruit : en-tête (Legends en fond, classements, copie) puis toutes les
 * cartes en grandes images par type, chacune ouvrant sa fiche.
 */
export async function MetaDeckView({
  deck,
  product,
  starterSet,
}: {
  deck: MetaDeckDetail;
  product?: string;
  /** Starter deck : son set Retail anglais (ses cartes s'ouvrent en Beta). */
  starterSet?: string;
}) {
  const [t, locale, typeGroups] = await Promise.all([getTranslations("decks"), getLocale(), cardGroups(deck.lines)]);
  // Sideboard toujours montré, ses places libres vides (toutes pour un deck publié sans sideboard).
  const groups = [...typeGroups, { key: SIDEBOARD_GROUP, label: t("sideboard"), lines: deck.sideboardLines, slots: DECK_RULES.sideboard }];
  const title = product ?? deck.legends.map((legend) => legend.name).join(" / ");
  const unknownCopies = deck.unknownCards.reduce((sum, line) => sum + line.quantity, 0);
  // Taille du deck hors Legends (40 cartes pour 3 Legends).
  const total = deck.lines.reduce((sum, line) => sum + (line.cardType === "Legend" ? 0 : line.quantity), 0) + unknownCopies;
  const copy = product ? { ...metaDeckCopy(deck, product), name: product } : metaDeckCopy(deck, t("meta.title"));
  const dateFormat = new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const kindLabel = { weekly: t("meta.kindWeekly"), tournament: t("meta.kindTournament"), season: t("meta.kindSeason"), ljd: t("meta.kindLjd") };

  return (
    <DeckPlayArea name={title} cards={copy.cards}>
      <div className="mx-auto flex w-full min-w-0 max-w-[1100px] flex-col gap-6 px-3 pt-4 pb-24 sm:px-4 sm:pt-6 sm:pb-10">
        <Link href="/decks/meta" className="inline-flex h-10 items-center gap-1.5 self-start text-sm text-muted hover:text-cyan">
          <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M10 3 5 8l5 5" />
          </svg>
          {t("meta.title")}
        </Link>

        <header className="relative overflow-hidden border border-line bg-panel">
          {/* Legends en fond, estompées : l'identité visuelle du deck sans gêner la lecture. */}
          <div className="absolute inset-0 grid grid-cols-3 opacity-35" aria-hidden="true">
            {deck.legends.map((legend) =>
              legend.imagePath ? (
                <CardImage key={legend.cardId} src={legend.imagePath} alt="" sizes="370px" className="h-full w-full object-cover object-top" />
              ) : (
                <span key={legend.cardId} />
              ),
            )}
          </div>
          <div className="absolute inset-0 bg-[linear-gradient(0deg,var(--color-panel)_25%,color-mix(in_srgb,var(--color-panel)_75%,transparent)_100%)]" aria-hidden="true" />

          <div className="relative flex flex-col gap-4 p-5 sm:p-8">
            <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-cyan">
              <span className="border border-cyan/50 bg-black/40 px-2 py-0.5">{product ? t("precon.badge") : t("meta.played", { n: deck.appearanceCount })}</span>
              {deck.averagePlacement != null ? (
                <span className="border border-line bg-black/40 px-2 py-0.5 text-muted">{t("meta.average", { avg: deck.averagePlacement })}</span>
              ) : null}
              <span className="border border-line bg-black/40 px-2 py-0.5 text-muted">{t("meta.cardCount", { n: total })}</span>
            </p>
            <h1 className="text-2xl text-yellow sm:text-4xl">{title}</h1>
            {product ? (
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-foreground">
                {deck.legends.map((legend) => (
                  <span key={legend.cardId} className="inline-flex items-center gap-1.5">
                    <span className={`h-2 w-2 rounded-full ${colorDotClass(legend.color)}`} aria-hidden="true" />
                    {legend.name}
                  </span>
                ))}
              </p>
            ) : null}

            {deck.appearances.length > 0 ? (
              <ul className="flex flex-col gap-1 text-sm text-muted">
                {deck.appearances.map((appearance) => (
                  <li key={`${appearance.sourceUrl}-${appearance.placement}`}>
                    <a href={appearance.sourceUrl} target="_blank" rel="noopener noreferrer" className="hover:text-cyan hover:underline">
                      <span className="font-semibold text-foreground">{t("meta.placement", { n: appearance.placement })}</span>
                      {" · "}
                      {kindLabel[appearance.kind]} · {appearance.name} · {dateFormat.format(new Date(appearance.date))}
                      {appearance.stats ? <AppearanceStats stats={appearance.stats} /> : null}
                      <span className="sr-only"> ({t("meta.source")})</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <PlayDeckButton />
            </div>
            <MetaDeckCopy name={copy.name} cards={copy.cards} sideboard={copy.sideboard} unknownCopies={unknownCopies} />
          </div>
        </header>

        <DeckCardGallery groups={groups} starterSet={starterSet} />

        {deck.unknownCards.length > 0 ? (
          <section className="border border-yellow/40 bg-panel p-4">
            <h2 className="text-sm font-semibold text-yellow">{t("meta.unknownCards", { n: unknownCopies })}</h2>
            <ul className="mt-2 flex flex-col gap-1 text-sm text-muted">
              {deck.unknownCards.map((line) => (
                <li key={line.name}>
                  <span className="font-mono tabular-nums">{line.quantity}×</span> {line.name}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </DeckPlayArea>
  );
}
