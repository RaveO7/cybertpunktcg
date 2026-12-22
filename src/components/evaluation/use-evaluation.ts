"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type SelectedPrinting, selectPrintings } from "@/lib/card-recognition/select-printings";
import { type PhotoResult, recognizePhotos } from "@/lib/client/recognize-photos";
import type { CatalogDTO, PrintingDTO } from "@/lib/types";

export type AnalysedPhoto = { id: string; name: string; url: string } & PhotoResult;

export type EvaluatedCard = SelectedPrinting & {
  id: string;
  photoId: string;
  /** Numéro affiché sur la photo et dans la liste. */
  number: number;
};

type Progress = { done: number; total: number };

/** Photos analysées et cartes trouvées ; tout reste dans la page, rien n'est enregistré. */
export function useEvaluation(catalog: CatalogDTO | null) {
  const [photos, setPhotos] = useState<AnalysedPhoto[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [corrected, setCorrected] = useState<ReadonlyMap<string, string>>(new Map());
  const abortRef = useRef<AbortController | null>(null);
  const urlsRef = useRef<string[]>([]);

  // Quitter la page arrête l'analyse et libère les photos.
  useEffect(
    () => () => {
      abortRef.current?.abort();
      for (const url of urlsRef.current) URL.revokeObjectURL(url);
    },
    [],
  );

  const cards = useMemo<EvaluatedCard[]>(() => {
    if (!catalog) return [];
    const printings = new Map(catalog.printings.map((printing) => [printing.id, printing]));
    const found = photos.flatMap((photo) =>
      photo.status === "ok"
        ? selectPrintings(photo.cards, catalog.printings).map((selected, i) => ({ ...selected, id: `${photo.id}:${i}`, photoId: photo.id }))
        : [],
    );
    return found
      .filter((card) => !removed.has(card.id))
      .map((card, i) => {
        const chosen = printings.get(corrected.get(card.id) ?? "");
        return { ...card, number: i + 1, ...(chosen ? { printing: chosen, uncertain: false } : {}) };
      });
  }, [catalog, photos, removed, corrected]);

  async function analyse(files: File[]) {
    if (files.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ done: 0, total: files.length });
    try {
      await recognizePhotos(files, controller.signal, (file, result) => {
        const url = URL.createObjectURL(file);
        urlsRef.current.push(url);
        setPhotos((current) => [...current, { id: url, name: file.name, url, ...result }]);
        setProgress((current) => current && { ...current, done: current.done + 1 });
      });
    } finally {
      if (!controller.signal.aborted) setProgress(null);
    }
  }

  function clear() {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
    setPhotos([]);
    setRemoved(new Set());
    setCorrected(new Map());
  }

  return {
    photos,
    cards,
    progress,
    analyse,
    clear,
    remove: (id: string) => setRemoved((current) => new Set(current).add(id)),
    choose: (id: string, printing: PrintingDTO["id"]) => setCorrected((current) => new Map(current).set(id, printing)),
  };
}
