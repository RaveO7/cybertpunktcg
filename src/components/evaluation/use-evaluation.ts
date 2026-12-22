"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type Point, type Quad, quadAround, quadBounds } from "@/lib/card-recognition/geometry";
import { selectPrintings } from "@/lib/card-recognition/select-printings";
import { createPhotoRecognizer, type PhotoCard, type PhotoRecognizer, type PhotoResult } from "@/lib/client/recognize-photos";
import type { CatalogDTO, PrintingDTO } from "@/lib/types";

type Recognized = Extract<PhotoResult, { status: "ok" }>;
type CardWithUrl = PhotoCard & { cropUrl: string };

export type AnalysedPhoto = { id: string; name: string } & Omit<Recognized, "cards"> & { url: string; cards: CardWithUrl[] };
type RejectedPhoto = { id: string; name: string } & Exclude<PhotoResult, Recognized>;
export type EvaluatedPhotoState = AnalysedPhoto | RejectedPhoto;

export type EvaluatedCard = {
  id: string;
  photoId: string;
  /** Numéro affiché sur la photo et dans la liste. */
  number: number;
  printing: PrintingDTO;
  /** Un autre tirage se ressemble autant sur la photo et n'a pas le même prix. */
  uncertain: boolean;
  /** Place sur la photo ; null : ajoutée à la main sans la montrer. */
  quad: Quad | null;
  /** Morceau de photo ; null : ajoutée à la main. */
  cropUrl: string | null;
};

/** Carte ratée par la reconnaissance, donnée par l'utilisateur. */
type AddedCard = { id: string; photoId: string; printingId: string; quad: Quad | null };

type Progress = { done: number; total: number };

/** Largeur du cadre d'une carte montrée du doigt : celle des cartes voisines, sinon un cinquième de la photo. */
function usualCardWidth(photo: AnalysedPhoto): number {
  const widths = photo.cards.map(({ quad }) => quadBounds(quad).width).sort((a, b) => a - b);
  return widths[widths.length >> 1] ?? photo.width / 5;
}

/** Photos analysées et cartes trouvées ; tout reste dans la page, rien n'est enregistré. */
export function useEvaluation(catalog: CatalogDTO | null) {
  const [photos, setPhotos] = useState<EvaluatedPhotoState[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [corrected, setCorrected] = useState<ReadonlyMap<string, string>>(new Map());
  const [added, setAdded] = useState<AddedCard[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const recognizerRef = useRef<PhotoRecognizer | null>(null);
  const urlsRef = useRef<string[]>([]);

  // Quitter la page arrête l'analyse et libère les photos.
  useEffect(
    () => () => {
      abortRef.current?.abort();
      recognizerRef.current?.close();
      for (const url of urlsRef.current) URL.revokeObjectURL(url);
    },
    [],
  );

  const cards = useMemo<EvaluatedCard[]>(() => {
    if (!catalog) return [];
    const printings = new Map(catalog.printings.map((printing) => [printing.id, printing]));
    const all = photos.flatMap((photo) => {
      if (photo.status !== "ok") return [];
      const found = selectPrintings(photo.cards, catalog.printings).map(({ card, printing, uncertain }, i) => ({
        id: `${photo.id}:${i}`,
        photoId: photo.id,
        printing,
        uncertain,
        quad: card.quad,
        cropUrl: card.cropUrl,
      }));
      const byHand = added.flatMap(({ id, photoId, printingId, quad }) => {
        const printing = photoId === photo.id ? printings.get(printingId) : undefined;
        return printing ? [{ id, photoId, printing, uncertain: false, quad, cropUrl: null }] : [];
      });
      return [...found, ...byHand];
    });
    return all
      .filter((card) => !removed.has(card.id))
      .map((card, i) => {
        const chosen = printings.get(corrected.get(card.id) ?? "");
        return { ...card, number: i + 1, ...(chosen ? { printing: chosen, uncertain: false } : {}) };
      });
  }, [catalog, photos, added, removed, corrected]);

  function keepUrl(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    urlsRef.current.push(url);
    return url;
  }

  async function analyse(files: File[]) {
    if (files.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ done: 0, total: files.length });
    try {
      recognizerRef.current ??= createPhotoRecognizer();
      await recognizerRef.current.recognize(files, controller.signal, (file, result) => {
        const base = { id: crypto.randomUUID(), name: file.name };
        const photo: EvaluatedPhotoState =
          result.status === "ok"
            ? { ...base, ...result, url: keepUrl(result.preview), cards: result.cards.map((card) => ({ ...card, cropUrl: keepUrl(card.crop) })) }
            : { ...base, ...result };
        setPhotos((current) => [...current, photo]);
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
    setAdded([]);
    setRemoved(new Set());
    setCorrected(new Map());
  }

  /** Ajoute une carte ratée ; renvoie son identifiant. */
  function add(photo: AnalysedPhoto, printingId: string, point: Point | null): string {
    const id = crypto.randomUUID();
    const quad = point && quadAround(point, usualCardWidth(photo));
    setAdded((current) => [...current, { id, photoId: photo.id, printingId, quad }]);
    return id;
  }

  return {
    photos,
    cards,
    progress,
    analyse,
    clear,
    add,
    remove: (id: string) => setRemoved((current) => new Set(current).add(id)),
    choose: (id: string, printing: PrintingDTO["id"]) => setCorrected((current) => new Map(current).set(id, printing)),
  };
}
