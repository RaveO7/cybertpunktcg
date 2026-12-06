"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useCollection } from "@/components/CollectionProvider";
import { useDeckCatalog } from "@/components/decks/hooks";
import { requestCatalog } from "@/lib/boot-requests";
import { playOrder } from "@/lib/deck-play";
import type { DeckEntry } from "@/lib/deck-rules";
import type { CatalogDTO } from "@/lib/types";

// Table de jeu chargée au premier « Play » : rien de plus au chargement de la page du deck.
const DeckPlayTable = dynamic(() => import("@/components/decks/play/DeckPlayTable").then((module) => module.DeckPlayTable));

type DeckPlay = { start: () => void; status: "idle" | "loading" | "error"; disabled: boolean };

const DeckPlayContext = createContext<DeckPlay | null>(null);

/** État du mode Play du deck englobant, pour son bouton « Play ». */
export function useDeckPlay() {
  const value = useContext(DeckPlayContext);
  if (!value) throw new Error("useDeckPlay must be used within DeckPlayArea");
  return value;
}

/**
 * Page d'un deck pouvant passer en mode Play : la table de jeu prend la place du contenu, qui reste monté
 * (masqué) pour être rendu tel quel en quittant (recherche, onglet de l'éditeur…).
 */
export function DeckPlayArea({ name, cards, children }: { name: string; cards: DeckEntry[]; children: ReactNode }) {
  const collection = useCollection();
  // Visiteur : CollectionProvider ne charge pas le catalogue ; il est demandé au premier « Play ».
  const [ownCatalog, setOwnCatalog] = useState<CatalogDTO | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error" | "playing">("idle");
  const catalog = collection.catalog ?? ownCatalog;
  const index = useDeckCatalog(catalog);
  const lines = playOrder(cards, index.cardsById);
  const returnFocus = useRef<HTMLElement | null>(null);
  const returnScroll = useRef(0);
  const empty = cards.every((entry) => entry.quantity <= 0) || (catalog !== null && lines.length === 0);

  async function start() {
    if (state === "loading") return;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // La page défile dans le <main> d'AppFrame, pas dans la fenêtre.
    returnScroll.current = document.getElementById("contenu")?.scrollTop ?? 0;
    if (!catalog) {
      setState("loading");
      // Seul échec possible : réseau coupé (pas de cause à remonter) ; le message traduit s'affiche sous le bouton.
      const loaded = await requestCatalog().catch(() => null);
      if (!loaded) {
        setState("error");
        return;
      }
      setOwnCatalog(loaded);
    }
    setState("playing");
  }

  function quit() {
    setState("idle");
    // Après le rendu : la page revient où elle était, puis le focus sur « Play ».
    requestAnimationFrame(() => {
      document.getElementById("contenu")?.scrollTo({ top: returnScroll.current });
      returnFocus.current?.focus({ preventScroll: true });
    });
  }

  const playing = state === "playing" && lines.length > 0;
  return (
    <DeckPlayContext.Provider value={{ start: () => void start(), status: state === "playing" ? "idle" : state, disabled: empty }}>
      {/* « hidden » ne suffirait pas : la classe display:contents l'emporte sur l'attribut. */}
      <div className={playing ? "hidden" : "contents"}>
        {children}
      </div>
      {playing ? <DeckPlayTable name={name} lines={lines} printingsByCard={index.printingsByCard} onQuit={quit} /> : null}
    </DeckPlayContext.Provider>
  );
}
