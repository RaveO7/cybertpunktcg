// Decks du méta qui jouent la carte : contenu propre à chaque fiche, et lien vers les listes complètes.
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import type { CardMetaDecks as MetaDecks } from "@/lib/meta-decks/card-decks";

export async function CardMetaDecks({ locale, name, meta }: { locale: Locale; name: string; meta: MetaDecks }) {
  const t = await getTranslations({ locale, namespace: "card" });
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-lg uppercase tracking-wide text-yellow">{t("metaDecks", { name })}</h2>
      <p className="text-sm text-muted">{t("metaDecksCount", { count: meta.count, total: meta.total })}</p>
      <ul className="grid gap-2 sm:grid-cols-3">
        {meta.decks.map((deck) => (
          <li key={deck.id}>
            <Link href={{ pathname: "/decks/meta/[id]", params: { id: deck.id } }} className="flex h-full flex-col gap-1 border border-line bg-panel p-3 text-sm hover:border-cyan">
              <span className="text-foreground">{deck.legends.join(" / ") || "—"}</span>
              <span className="text-xs text-muted">{t("metaDeckCopies", { quantity: deck.quantity, event: deck.event, placement: deck.placement })}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/decks/meta" className="self-start text-sm text-cyan underline-offset-4 hover:underline">
        {t("metaDecksAll")} →
      </Link>
    </section>
  );
}
