"use client";

// Chargement de l'annuaire (cf. specs/tournaments/discovery) : liste par blocs de 50 complétée
// par « Voir plus », ou lieux de la carte. Un changement de filtre repart du premier bloc.

import { useEffect, useRef, useState } from "react";
import { api, isAbort, type Parsed } from "@/lib/client/api";
import { usePageRestored } from "@/lib/client/use-page-restored";
import type { DirectoryResult } from "@/lib/tournament/directory";

type ListResult = Parsed<"publicDirectorySchema">;
type MapResult = Parsed<"directoryMapSchema">;

export function useDirectoryResults({
  apiQuery,
  view,
  initial,
  embedded,
}: {
  /** Filtres de l'API (sans numéro de page), `view=map` compris pour la carte. */
  apiQuery: string;
  view: "list" | "map";
  initial: DirectoryResult | null;
  embedded: boolean;
}) {
  const [list, setList] = useState<ListResult | null>(initial);
  const [map, setMap] = useState<MapResult | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Sur l'accueil, page générée à l'avance : les données du rendu serveur peuvent dater, la liste est
  // redemandée dès l'affichage. Ailleurs, la liste est rendue à chaque visite : pas de second chargement.
  const serverRendered = initial !== null && !embedded && view === "list";
  const firstLoad = useRef(serverRendered);
  const restored = usePageRestored();
  // Requête des résultats affichés : la redemander (retour sur la page) ne repasse pas par « Chargement… ».
  const shownQuery = useRef(serverRendered ? apiQuery : null);
  const moreController = useRef<AbortController | null>(null);

  useEffect(() => {
    if (firstLoad.current) {
      firstLoad.current = false;
      return;
    }
    // Un « Voir plus » en cours viserait l'ancienne liste : abandonné.
    moreController.current?.abort();
    const controller = new AbortController();
    const load = async () => {
      if (shownQuery.current !== apiQuery) setLoading(true);
      try {
        const url = `/api/tournaments/public?${apiQuery}`;
        if (view === "map") setMap(await api(url, { schema: "directoryMapSchema", signal: controller.signal, cache: "no-cache" }));
        else setList(await api(url, { schema: "publicDirectorySchema", signal: controller.signal, cache: "no-cache" }));
        shownQuery.current = apiQuery;
        setError(false);
      } catch (reason) {
        if (!isAbort(reason)) setError(true);
      } finally {
        setLoading(false);
      }
    };
    const timer = window.setTimeout(() => void load(), 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [apiQuery, view, restored]);

  async function loadMore() {
    if (!list || loadingMore) return;
    const controller = new AbortController();
    moreController.current = controller;
    setLoadingMore(true);
    try {
      const next = await api(`/api/tournaments/public?${apiQuery}&page=${list.page + 1}`, {
        schema: "publicDirectorySchema",
        signal: controller.signal,
        cache: "no-cache",
      });
      setList((current) => (current ? { ...next, entries: [...current.entries, ...next.entries] } : next));
      setError(false);
    } catch (reason) {
      if (!isAbort(reason)) setError(true);
    } finally {
      setLoadingMore(false);
    }
  }

  const remaining = list ? Math.max(0, list.total - list.entries.length) : 0;
  // Carte pas encore chargée : la date de la liste reste valable.
  const updatedAt = (view === "map" ? map?.officialUpdatedAt : null) ?? list?.officialUpdatedAt ?? null;
  return { list, map, error, loading, loadingMore, remaining, updatedAt, loadMore };
}
