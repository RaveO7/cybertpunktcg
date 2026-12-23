"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { CardImage } from "@/components/CardImage";
import { useCollection } from "@/components/CollectionProvider";
import type { SharedBinderData } from "@/components/SharedBinderProvider";
import { useWishlist } from "@/components/WishlistProvider";
import { printingTitle } from "@/lib/cards/printings";
import { possibleTrades, type TradeCard } from "@/lib/cards/trade";
import { WISHLIST_ENABLED } from "@/lib/site";
import type { CardDTO } from "@/lib/types";

/** Échanges possibles avec le propriétaire du classeur ; rien pour un visiteur sans compte ni sur son propre classeur. */
export function SharedBinderTrades({ data }: { data: SharedBinderData }) {
  const t = useTranslations("share.trade");
  const { user, ready, error, items } = useCollection();
  const { items: wishlist } = useWishlist();
  const comparable = Boolean(user) && ready && !error;
  const trades = useMemo(
    () =>
      comparable
        ? possibleTrades({
            mine: items,
            theirs: data.items,
            printings: data.catalog.printings,
            wishes: new Set(WISHLIST_ENABLED ? wishlist.map(({ printingId }) => printingId) : []),
          })
        : null,
    [comparable, items, wishlist, data],
  );
  const cards = useMemo(() => new Map(data.catalog.cards.map((card) => [card.id, card])), [data.catalog.cards]);

  if (!trades) return null;
  return (
    <section className="mt-8 border-t border-line pt-6">
      <h2 className="text-xl text-yellow">{t("title")}</h2>
      <p className="mt-1 text-sm text-muted">{t("hint")}</p>
      <TradeList title={t("theirs", { n: trades.forMe.length, name: data.ownerName })} trades={trades.forMe} cards={cards} />
      <TradeList title={t("mine", { n: trades.forThem.length, name: data.ownerName })} trades={trades.forThem} cards={cards} />
    </section>
  );
}

function TradeList({ title, trades, cards }: { title: string; trades: TradeCard[]; cards: Map<string, CardDTO> }) {
  const t = useTranslations("share.trade");
  if (trades.length === 0) return <p className="mt-4 text-sm text-muted">{title}</p>;
  return (
    <details className="mt-4 border border-line bg-panel">
      <summary className="min-h-12 cursor-pointer p-3 text-sm text-foreground hover:text-cyan">{title}</summary>
      <ul className="border-t border-line">
        {trades.map(({ printing, spare, wished }) => (
          <li key={printing.id} className="flex items-center gap-3 border-t border-line/60 p-3 first:border-t-0">
            {printing.imagePath ? <CardImage src={printing.imagePath} alt="" loading="lazy" className="h-16 w-11 shrink-0 bg-black object-contain" /> : null}
            <span className="min-w-0 flex-1 text-sm">
              {printingTitle(cards.get(printing.cardId), printing)}
              <span className="block font-mono text-xs text-muted">
                {printing.language.toUpperCase()} · #{printing.collectorNumber} · {printing.setName}
              </span>
              {wished ? <span className="block text-xs text-yellow">{t("wished")}</span> : null}
            </span>
            <span className="font-mono text-sm text-cyan">×{spare}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
