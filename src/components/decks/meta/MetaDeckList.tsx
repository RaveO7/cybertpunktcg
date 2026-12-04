"use client";

import { useEffect, useMemo } from "react";
import { useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { useDeckCatalog, useDecks } from "@/components/decks/hooks";
import { MetaDeckCard, type MetaCompletion } from "@/components/decks/meta/MetaDeckCard";
import { PreconDecks } from "@/components/decks/meta/PreconDecks";
import { Link } from "@/i18n/navigation";
import { deckShortfall, ownedCopiesByCard, type DeckLine } from "@/lib/deck-rules";
import { metaDeckCopy } from "@/lib/meta-decks/copy";
import type { MetaDeckDTO, MetaSort } from "@/lib/meta-decks/read";
import type { PreconDeckDTO } from "@/lib/precon-decks/read";
import { SESSION_HINT_COOKIE } from "@/lib/session-cookie";

/**
 * Liste des decks méta. Connecté : catalogue et collection chargés pour la complétion de chaque deck
 * (les cartes inconnues du catalogue comptent comme manquantes). Visiteur : decks seuls.
 */
export function MetaDeckList({
  decks,
  precons,
  sort,
  pages,
  hasMore,
}: {
  decks: MetaDeckDTO[];
  precons: PreconDeckDTO[];
  sort: MetaSort;
  pages: number;
  hasMore: boolean;
}) {
  const t = useTranslations("decks.meta");
  const { user, session, catalog, items, requireCatalog, requireSession } = useCollection();
  const { cardsById, printingsByCard } = useDeckCatalog(user ? catalog : null);
  const { create } = useDecks();
  // Page publique : la session n'est vérifiée d'elle-même que si elle est mémorisée sur l'appareil. Cookie
  // de session présent sans mémoire locale (stockage vidé, autre onglet) : vérification demandée ; un vrai
  // visiteur, sans cookie, n'envoie aucune requête.
  useEffect(() => {
    if (session === "guest" && new RegExp(`(?:^|;\\s*)${SESSION_HINT_COOKIE}=`).test(document.cookie)) requireSession();
  }, [session, requireSession]);
  useEffect(() => {
    if (user) requireCatalog();
  }, [user, requireCatalog]);

  const completions = useMemo(() => {
    const result = new Map<string, MetaCompletion>();
    if (!user || !catalog) return result;
    const owned = ownedCopiesByCard(items, catalog.printings);
    for (const deck of [...decks, ...precons]) {
      const lines: DeckLine[] = deck.cards.flatMap(({ cardId, quantity }) => {
        const card = cardsById.get(cardId);
        return card ? [{ card, quantity }] : [];
      });
      const shortfall = deckShortfall(lines, printingsByCard, owned);
      // Cartes inconnues du site, ou absentes du catalogue chargé (copie plus ancienne) : manquantes.
      const unknown =
        deck.unknownCards.reduce((sum, line) => sum + line.quantity, 0) +
        deck.cards.reduce((sum, line) => sum + (cardsById.has(line.cardId) ? 0 : line.quantity), 0);
      result.set(deck.id, {
        ownedCopies: shortfall.ownedCopies,
        totalCopies: shortfall.totalCopies + unknown,
        missingCopies: shortfall.missingCopies + unknown,
        missingCost: shortfall.missingCost,
      });
    }
    return result;
  }, [user, catalog, items, decks, precons, cardsById, printingsByCard]);

  const copyDeck = async (deck: MetaDeckDTO) => (await create(metaDeckCopy(deck, t("title")))).id;

  const sortLabel = { recent: t("sortRecent"), played: t("sortPlayed"), best: t("sortBest") };
  const sortClass = (active: boolean) =>
    `border px-3 py-1.5 text-xs font-semibold transition ${active ? "border-yellow text-yellow" : "border-line text-muted hover:text-foreground"}`;

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1100px] flex-col gap-4 px-3 pt-4 pb-24 sm:px-4 sm:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2" role="group" aria-label={t("sortLabel")}>
          {(["recent", "played", "best"] as const).map((key) => (
            <Link
              key={key}
              href={{ pathname: "/decks/meta", query: key === "recent" ? {} : { sort: key } }}
              aria-current={sort === key ? "true" : undefined}
              className={sortClass(sort === key)}
              scroll={false}
            >
              {sortLabel[key]}
            </Link>
          ))}
        </div>
        {user ? null : <p className="text-xs text-muted">{t("signIn")}</p>}
      </div>

      {decks.length === 0 ? (
        <p className="border border-line bg-panel p-5 text-sm text-muted">{t("empty")}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {decks.map((deck) => (
            <MetaDeckCard key={deck.id} deck={deck} completion={completions.get(deck.id) ?? null} onCopy={user ? copyDeck : null} />
          ))}
        </ul>
      )}

      {hasMore ? (
        <Link
          href={{ pathname: "/decks/meta", query: { ...(sort === "recent" ? {} : { sort }), pages: String(pages + 1) } }}
          scroll={false}
          className="self-center border border-line px-4 py-2 text-sm font-semibold text-muted transition hover:border-cyan hover:text-cyan"
        >
          {t("more")}
        </Link>
      ) : null}

      <PreconDecks decks={precons} completions={completions} onCreate={user ? create : null} />
    </div>
  );
}
