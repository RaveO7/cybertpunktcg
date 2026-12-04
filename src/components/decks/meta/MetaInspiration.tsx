import { useTranslations } from "next-intl";
import { MetaDeckCard } from "@/components/decks/meta/MetaDeckCard";
import { Link } from "@/i18n/navigation";
import { metaDeckCopy } from "@/lib/meta-decks/copy";
import type { MetaDeckDTO } from "@/lib/meta-decks/read";
import type { DeckDTO } from "@/lib/types";
import type { DeckEntry } from "@/lib/deck-rules";

/**
 * Decks méta les plus joués, montrés sous « Mes decks » tant que l'utilisateur n'a aucun deck : de quoi
 * s'inspirer ou copier une liste. Sans complétion (le catalogue n'est pas chargé sans deck, cf. DecksScreen).
 */
export function MetaInspiration({
  decks,
  onCreate,
}: {
  decks: MetaDeckDTO[];
  onCreate: (input: { name?: string; cards?: DeckEntry[] }) => Promise<DeckDTO>;
}) {
  const t = useTranslations("decks.meta");
  if (decks.length === 0) return null;
  const copyDeck = async (deck: MetaDeckDTO) => (await onCreate(metaDeckCopy(deck, t("title")))).id;
  return (
    <section aria-labelledby="meta-inspiration" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="meta-inspiration" className="text-lg text-cyan">
            {t("inspirationTitle")}
          </h2>
          <p className="text-sm text-muted">{t("inspirationText")}</p>
        </div>
        <Link href="/decks/meta" className="text-sm font-semibold text-cyan underline">
          {t("inspirationAll")}
        </Link>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {decks.map((deck) => (
          <MetaDeckCard key={deck.id} deck={deck} completion={null} onCopy={copyDeck} />
        ))}
      </ul>
    </section>
  );
}
