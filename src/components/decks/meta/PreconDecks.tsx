import { useTranslations } from "next-intl";
import { MetaDeckCard, type MetaCompletion } from "@/components/decks/meta/MetaDeckCard";
import type { DeckEntry } from "@/lib/deck-rules";
import type { PreconDeckDTO } from "@/lib/precon-decks/read";

/**
 * Starter decks vendus tout prêts (cf. src/lib/precon-decks) : copiables tels quels dans Mes decks, sous le
 * nom du produit. Montrés dans l'onglet Méta et sous « Mes decks » tant qu'il est vide.
 */
export function PreconDecks({
  decks,
  completions,
  onCreate,
}: {
  decks: PreconDeckDTO[];
  completions?: Map<string, MetaCompletion>;
  /** null : visiteur (pas de copie). */
  onCreate: ((input: { name: string; cards: DeckEntry[] }) => Promise<{ id: string }>) | null;
}) {
  const t = useTranslations("decks.precon");
  if (decks.length === 0) return null;
  const copy = onCreate
    ? async (deck: PreconDeckDTO) => (await onCreate({ name: deck.name, cards: deck.cards.map(({ cardId, quantity }) => ({ cardId, quantity })) })).id
    : null;
  return (
    <section aria-labelledby="precon-decks" className="flex flex-col gap-3">
      <div>
        <h2 id="precon-decks" className="text-lg text-cyan">
          {t("title")}
        </h2>
        <p className="text-sm text-muted">{t("text")}</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {decks.map((deck) => (
          <MetaDeckCard
            key={deck.id}
            deck={deck}
            product={deck.name}
            completion={completions?.get(deck.id) ?? null}
            onCopy={copy ? () => copy(deck) : null}
          />
        ))}
      </ul>
    </section>
  );
}
