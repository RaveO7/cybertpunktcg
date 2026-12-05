"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useCollection } from "@/components/CollectionProvider";
import { useDeckCatalog } from "@/components/decks/hooks";
import { buttonClass } from "@/components/decks/ui";
import { OverlaySkeleton } from "@/components/site/ScreenSkeleton";
import { requestCatalog } from "@/lib/boot-requests";
import { playOrder } from "@/lib/deck-play";
import type { DeckEntry } from "@/lib/deck-rules";
import type { CatalogDTO } from "@/lib/types";

// Visionneuse chargée au premier clic : rien de plus au chargement de la page du deck.
const DeckPlayer = dynamic(() => import("@/components/decks/play/DeckPlayer").then((module) => module.DeckPlayer), {
  loading: () => <OverlaySkeleton />,
});

/** Bouton « Play » d'un deck : ouvre la visionneuse carte par carte (visiteur compris). */
export function PlayDeckButton({ cards }: { cards: DeckEntry[] }) {
  const t = useTranslations();
  const collection = useCollection();
  // Visiteur : CollectionProvider ne charge pas le catalogue ; il est demandé au clic.
  const [ownCatalog, setOwnCatalog] = useState<CatalogDTO | null>(null);
  const [state, setState] = useState<"closed" | "loading" | "open" | "error">("closed");
  const catalog = collection.catalog ?? ownCatalog;
  const index = useDeckCatalog(catalog);
  const lines = playOrder(cards, index.cardsById);
  const empty = cards.every((entry) => entry.quantity <= 0) || (catalog !== null && lines.length === 0);

  async function open() {
    if (state === "loading") return;
    if (!catalog) {
      setState("loading");
      // Seul échec possible : réseau coupé (pas de cause à remonter) ; le message traduit est affiché sous le bouton.
      const loaded = await requestCatalog().catch(() => null);
      if (!loaded) {
        setState("error");
        return;
      }
      setOwnCatalog(loaded);
    }
    setState("open");
  }

  return (
    <>
      <button type="button" className={`${buttonClass} gap-1.5`} disabled={empty} aria-busy={state === "loading"} onClick={() => void open()}>
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true" fill="currentColor">
          <path d="M4 2.5v11l9-5.5z" />
        </svg>
        {t("decks.play.open")}
      </button>
      {state === "error" ? (
        <p role="alert" className="w-full text-sm text-yellow">
          {t("errors.body")}
        </p>
      ) : null}
      {state === "open" && lines.length > 0 ? (
        <DeckPlayer lines={lines} printingsByCard={index.printingsByCard} onClose={() => setState("closed")} />
      ) : null}
    </>
  );
}
