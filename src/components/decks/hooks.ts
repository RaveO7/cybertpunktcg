"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { useCollection } from "@/components/CollectionProvider";
import { useCachedJson } from "@/components/data-cache";
import { api } from "@/lib/client/api";
import { cardLanguage, previewPrinting } from "@/lib/cards/default-printing";
import { useTranslatedRequest } from "@/lib/client/use-api-error-message";
import { compareDeckLines, extensionsByCard, isDeckCard, type DeckEntry } from "@/lib/deck-rules";
import type { CardDTO, CatalogDTO, DeckDTO, PrintingDTO } from "@/lib/types";

type DeckPatch = { name?: string; cards?: DeckEntry[]; sideboard?: DeckEntry[] };

const DECKS_URL = "/api/decks";
const NO_DECKS: DeckDTO[] = [];

/** Decks du compte : copie en cache affichée aussitôt, rechargés à chaque visite, mis à jour localement. */
export function useDecks() {
  const { user } = useCollection();
  const t = useTranslations("errors.request");
  const translated = useTranslatedRequest();
  const { data, error, mutate, retry } = useCachedJson(user ? DECKS_URL : null, "decksSchema");
  const decks = data?.decks ?? NO_DECKS;
  const setDecks = useCallback(
    (update: (current: DeckDTO[]) => DeckDTO[]) => mutate((current) => ({ decks: update(current?.decks ?? []) })),
    [mutate],
  );

  // Decks supprimés pendant la visite : l'adresse d'un deck qu'on vient de supprimer mène à la liste,
  // pas au message « deck introuvable », le temps que la navigation se fasse.
  const [deletedIds, setDeletedIds] = useState<ReadonlySet<string>>(() => new Set());

  const replace = useCallback(
    (deck: DeckDTO) => setDecks((current) => [deck, ...current.filter((entry) => entry.id !== deck.id)]),
    [setDecks],
  );

  return {
    ready: Boolean(user) && data !== undefined,
    error: error ? t("loadDecks") : null,
    retry,
    decks,
    deletedIds,
    replace,
    create: async (input: { name?: string; cards?: DeckEntry[]; sideboard?: DeckEntry[] }) => {
      const { deck } = await translated(api("/api/decks", { body: input, schema: "deckResponseSchema" }));
      replace(deck);
      return deck;
    },
    remove: async (id: string) => {
      await translated(api(`/api/decks/${id}`, { method: "DELETE" }));
      // Un seul rendu pour les deux : la liste vient d'un store externe (rendu synchrone), l'état React
      // serait sinon appliqué un rendu plus tard et le deck ouvert s'afficherait « introuvable ».
      flushSync(() => {
        setDeletedIds((current) => new Set(current).add(id));
        setDecks((current) => current.filter((deck) => deck.id !== id));
      });
    },
  };
}

/**
 * Index du catalogue utiles aux decks (calculés une fois par catalogue). Visuel des cartes : un tirage dans
 * la langue des cartes de l'interface, avec image de préférence.
 */
export function useDeckCatalog(catalog: CatalogDTO | null) {
  const language = cardLanguage(useLocale());
  return useMemo(() => {
    const cardsById = new Map<string, CardDTO>();
    const printingsByCard = new Map<string, PrintingDTO[]>();
    const preview = new Map<string, PrintingDTO>();
    const extensions = new Map<string, Set<string>>();
    if (!catalog) return { language, cardsById, printingsByCard, preview, extensions, pool: [] as CardDTO[] };
    for (const card of catalog.cards) cardsById.set(card.id, card);
    for (const printing of catalog.printings) {
      printingsByCard.set(printing.cardId, [...(printingsByCard.get(printing.cardId) ?? []), printing]);
    }
    for (const [cardId, printings] of printingsByCard) preview.set(cardId, previewPrinting(printings, language) ?? printings[0]);
    const pool = catalog.cards.filter(isDeckCard).sort((a, b) => compareDeckLines({ card: a, quantity: 1 }, { card: b, quantity: 1 }));
    return { language, cardsById, printingsByCard, preview, extensions: extensionsByCard(catalog.printings), pool };
  }, [catalog, language]);
}

export type SaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * Enregistrement automatique : les modifications sont regroupées (600 ms), une seule requête
 * à la fois, et la dernière version part même si l'on quitte la page entre-temps.
 */
export function useDeckSaver(deckId: string, onSaved: (deck: DeckDTO) => void) {
  const translated = useTranslatedRequest();
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<DeckPatch | null>(null);
  const inFlight = useRef(false);
  // Fin de l'envoi en cours (ne rejette jamais) : une suppression l'attend pour ne pas croiser l'enregistrement.
  const settled = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Suppression du deck en cours : rien ne part plus, et une réponse arrivée après ne remet pas le deck dans la liste.
  const paused = useRef(false);
  const onSavedRef = useRef(onSaved);
  useEffect(() => {
    onSavedRef.current = onSaved;
  }, [onSaved]);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (inFlight.current || paused.current) return;
    inFlight.current = true;
    const run = async () => {
      try {
        // Les modifications arrivées pendant une requête partent juste après.
        while (pending.current && !paused.current) {
          const body: DeckPatch = pending.current;
          pending.current = null;
          setStatus("saving");
          try {
            const { deck } = await translated(api(`/api/decks/${deckId}`, { method: "PATCH", body, schema: "deckResponseSchema" }));
            if (paused.current) return;
            onSavedRef.current(deck);
            setError(null);
            setStatus("saved");
          } catch (reason) {
            // On garde la modification pour « Réessayer », fusionnée avec les plus récentes.
            pending.current = { ...body, ...(pending.current ?? {}) };
            setError(reason instanceof Error ? reason.message : null);
            setStatus("error");
            return;
          }
        }
      } finally {
        inFlight.current = false;
      }
    };
    settled.current = run();
    await settled.current;
  }, [deckId, translated]);

  const queue = useCallback(
    (patch: DeckPatch) => {
      pending.current = { ...pending.current, ...patch };
      setStatus("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 600);
    },
    [flush],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (pending.current && !inFlight.current && !paused.current) {
        // Écran quitté : plus personne pour afficher un échec, l'envoi est fait au mieux.
        void api(`/api/decks/${deckId}`, { method: "PATCH", body: pending.current, keepalive: true }).catch(() => undefined);
      }
    },
    [deckId],
  );

  // Onglet fermé, rechargé ou appli mise en arrière-plan (mobile) : le délai de 600 ms n'aurait
  // pas le temps d'expirer, la modification en attente part tout de suite (keepalive : la requête
  // survit à la fermeture de la page).
  useEffect(() => {
    const sendNow = () => {
      if (!pending.current || inFlight.current || paused.current) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const body: DeckPatch = pending.current;
      pending.current = null;
      inFlight.current = true;
      settled.current = api(`/api/decks/${deckId}`, { method: "PATCH", body, keepalive: true, schema: "deckResponseSchema" })
        .then(({ deck }) => {
          inFlight.current = false;
          if (paused.current) return;
          onSavedRef.current(deck);
          setError(null);
          setStatus("saved");
          // Modifications faites entre-temps (retour sur l'appli) : enregistrement normal.
          if (pending.current) void flush();
        })
        .catch(() => {
          // La page est restée ouverte (simple passage en arrière-plan) : on garde la modification
          // et la file normale la renvoie (bouton « Réessayer » si le serveur la refuse encore).
          inFlight.current = false;
          pending.current = { ...body, ...(pending.current ?? {}) };
          void flush();
        });
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") sendNow();
    };
    window.addEventListener("pagehide", sendNow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", sendNow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [deckId, flush]);

  return {
    status,
    error,
    queue,
    retry: flush,
    /**
     * Avant de supprimer le deck : les modifications en attente sont gardées mais n'envoient plus rien,
     * et l'envoi déjà parti se termine avant la suppression (sinon le serveur les croise).
     */
    pause: async () => {
      paused.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      await settled.current;
    },
    /** Suppression échouée : l'enregistrement reprend avec ce qui attendait. */
    resume: () => {
      paused.current = false;
      if (pending.current) void flush();
    },
  };
}
