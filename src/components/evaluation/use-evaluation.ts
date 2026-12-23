"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type Quad, quadBounds, visibleShare } from "@/lib/card-recognition/geometry";
import { selectPrintings } from "@/lib/card-recognition/select-printings";
import { sendCorrection } from "@/lib/client/card-corrections";
import { copyPhotos } from "@/lib/client/copy-photos";
import { createPhotoRecognizer, type PhotoCard, type PhotoRecognizer, type PhotoResult } from "@/lib/client/recognize-photos";
import type { CatalogDTO, PrintingDTO } from "@/lib/types";
import { dropCutRepeats } from "./cut-repeats";
import { dropRetried } from "./drop-retried";
import { repeatedCards } from "./repeated-cards";

type Recognized = Extract<PhotoResult, { status: "ok" }>;
type CardWithUrl = PhotoCard & { cropUrl: string };

export type AnalysedPhoto = { id: string; name: string } & Omit<Recognized, "cards" | "missed"> & {
    url: string;
    cards: CardWithUrl[];
    missed: { quad: Quad; cropUrl: string }[];
  };
type RejectedPhoto = { id: string; name: string } & (Exclude<PhotoResult, Recognized> | { status: "unavailable"; reason: string });
export type EvaluatedPhotoState = AnalysedPhoto | RejectedPhoto;

export type EvaluatedCard = {
  id: string;
  photoId: string;
  /** Numéro affiché sur la photo et dans la liste. */
  number: number;
  printing: PrintingDTO;
  /** Impression trouvée par la reconnaissance ; null : carte ratée, ajoutée à la main. */
  foundId: string | null;
  /** Un autre tirage se ressemble autant sur la photo et n'a pas le même prix. */
  uncertain: boolean;
  /** Place sur la photo ; null : ajoutée à la main sans la montrer. */
  quad: Quad | null;
  /** Morceau de photo ; null : ajoutée à la main sans la montrer. */
  cropUrl: string | null;
};

/** Carte ratée par la reconnaissance, donnée par l'utilisateur. */
type AddedCard = { id: string; photoId: string; printingId: string; quad: Quad | null; cropUrl: string | null };

/** Carte du lot ajoutée sans photo. */
export type UnpicturedCard = { id: string; printing: PrintingDTO };

/** Carte vue sur une photo mais pas reconnue : à identifier. */
export type MissedCard = { id: string; photoId: string; quad: Quad; cropUrl: string };

/** Carte montrée du doigt : son morceau de photo et les tirages qui lui ressemblent. */
export type SpotSuggestion = { cropUrl: string; printings: PrintingDTO[] };

/** Téléchargement des cartes connues (`share` : part reçue), puis analyse des photos. */
type Progress = { step: "download"; share: number } | { step: "photos"; done: number; total: number };

/** Largeur du cadre d'une carte montrée du doigt : celle des cartes voisines, sinon un cinquième de la photo. */
export function usualCardWidth(photo: AnalysedPhoto): number {
  const widths = photo.cards.map(({ quad }) => quadBounds(quad).width).sort((a, b) => a - b);
  return widths[widths.length >> 1] ?? photo.width / 5;
}

/**
 * Photos analysées et cartes trouvées, gardées dans la page seulement. Avec `shareCorrections`, le morceau de photo
 * d'une carte corrigée est envoyé, sans compte, pour améliorer la reconnaissance.
 */
export function useEvaluation(catalog: CatalogDTO | null, shareCorrections: boolean) {
  const [photos, setPhotos] = useState<EvaluatedPhotoState[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  /** Photos choisies, gardées quand la connexion a empêché leur analyse. */
  const [waiting, setWaiting] = useState<File[]>([]);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [corrected, setCorrected] = useState<ReadonlyMap<string, string>>(new Map());
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [added, setAdded] = useState<AddedCard[]>([]);
  /** Cartes ajoutées une à une, sans photo : chacune compte pour un exemplaire de plus. */
  const [singles, setSingles] = useState<{ id: string; printingId: string }[]>([]);
  /** Tirages d'extensions entières : ceux déjà sur les photos ne sont pas comptés deux fois. */
  const [fromSets, setFromSets] = useState<ReadonlySet<string>>(new Set());
  const abortRef = useRef<AbortController | null>(null);
  const recognizerRef = useRef<PhotoRecognizer | null>(null);
  /** Images affichées, par adresse. */
  const imagesRef = useRef(new Map<string, Blob>());
  /** Propositions déjà cherchées, par cadre : une carte non reconnue s'ouvre sans attendre. */
  const suggestionsRef = useRef(new WeakMap<Quad, Promise<SpotSuggestion>>());

  // Quitter la page arrête l'analyse et libère les photos.
  useEffect(
    () => () => {
      abortRef.current?.abort();
      abortRef.current = null;
      recognizerRef.current?.close();
      for (const url of imagesRef.current.keys()) URL.revokeObjectURL(url);
    },
    [],
  );

  const cards = useMemo<EvaluatedCard[]>(() => {
    if (!catalog) return [];
    const printings = new Map(catalog.printings.map((printing) => [printing.id, printing]));
    const recognized = photos.flatMap((photo) => {
      if (photo.status !== "ok") return [];
      const frame = { left: 0, width: photo.width, ...photo.rows };
      return selectPrintings(photo.cards, catalog.printings).map(({ card, printing, uncertain }, i) => ({
        id: `${photo.id}:${i}`,
        photoId: photo.id,
        printing,
        foundId: printing.id,
        uncertain,
        quad: card.quad,
        cropUrl: card.cropUrl,
        visible: visibleShare(card.quad, frame),
      }));
    });
    const counted = dropCutRepeats(recognized);
    const all = photos.flatMap((photo): Omit<EvaluatedCard, "number">[] => {
      const found = counted.filter(({ photoId }) => photoId === photo.id).map(({ visible: _visible, ...card }) => card);
      const byHand = added.flatMap(({ id, photoId, printingId, quad, cropUrl }) => {
        const printing = photoId === photo.id ? printings.get(printingId) : undefined;
        return printing ? [{ id, photoId, printing, foundId: null, uncertain: false, quad, cropUrl }] : [];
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

  const unpictured = useMemo<UnpicturedCard[]>(() => {
    if (!catalog) return [];
    const printings = new Map(catalog.printings.map((printing) => [printing.id, printing]));
    const pictured = new Set(cards.map(({ printing }) => printing.id));
    const setEntries = [...fromSets].filter((id) => !pictured.has(id)).map((printingId) => ({ id: printingId, printingId }));
    return [...singles, ...setEntries].flatMap(({ id, printingId }) => {
      const printing = printings.get(printingId);
      return printing ? [{ id, printing }] : [];
    });
  }, [catalog, cards, singles, fromSets]);

  // Une carte identifiée garde le cadre de la place où elle manquait.
  const identified = new Set(added.filter(({ id }) => !removed.has(id)).map(({ quad }) => quad));
  const missed = photos.flatMap((photo): MissedCard[] =>
    photo.status === "ok"
      ? photo.missed
          .map((spot, i) => ({ id: `${photo.id}:missed:${i}`, photoId: photo.id, ...spot }))
          .filter(({ id, quad }) => !dismissed.has(id) && !identified.has(quad))
      : [],
  );

  function keepUrl(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    imagesRef.current.set(url, blob);
    return url;
  }

  async function analyse(chosen: File[]) {
    const controller = (abortRef.current ??= new AbortController());
    setProgress({ step: "download", share: 0 });
    const copies = await copyPhotos(chosen);
    if (controller.signal.aborted) return;
    const lost = copies.flatMap((copy): RejectedPhoto[] => (copy.status === "ok" ? [] : [{ id: crypto.randomUUID(), ...copy }]));
    // Une photo en échec choisie de nouveau remplace son échec, qui sinon resterait compté.
    const names = chosen.map(({ name }) => name);
    setPhotos((current) => [...dropRetried(current, names), ...lost]);
    const files = [...waiting, ...copies.flatMap((copy) => (copy.status === "ok" ? [copy.file] : []))];
    if (files.length === 0) {
      setProgress(null);
      return;
    }
    const recognizer = (recognizerRef.current ??= createPhotoRecognizer());
    setWaiting([]);
    const analysed: AnalysedPhoto[] = [];
    try {
      try {
        await recognizer.load(controller.signal, (share) => setProgress({ step: "download", share }));
      } catch (error) {
        if (controller.signal.aborted) return;
        // Remontée au suivi des erreurs ; les photos restent prêtes pour « Réessayer ».
        reportError(error);
        setWaiting(files);
        return;
      }
      setProgress({ step: "photos", done: 0, total: files.length });
      await recognizer.recognize(files, controller.signal, (file, result) => {
        const base = { id: crypto.randomUUID(), name: file.name };
        const photo: EvaluatedPhotoState =
          result.status === "ok"
            ? {
                ...base,
                ...result,
                url: keepUrl(result.preview),
                cards: result.cards.map((card) => ({ ...card, cropUrl: keepUrl(card.crop) })),
                missed: result.missed.map(({ quad, crop }) => ({ quad, cropUrl: keepUrl(crop) })),
              }
            : { ...base, ...result };
        if (photo.status === "ok") analysed.push(photo);
        setPhotos((current) => [...current, photo]);
        setProgress((current) => (current?.step === "photos" ? { ...current, done: current.done + 1 } : current));
      });
    } finally {
      if (!controller.signal.aborted) setProgress(null);
    }
    // Cherchées d'avance, une à la fois : une carte touchée entre-temps passe avant les suivantes.
    for (const photo of analysed) {
      for (const { quad } of photo.missed) {
        try {
          await suggest(photo, quad);
        } catch (error) {
          if (controller.signal.aborted) return;
          // Remontée au suivi des erreurs ; toucher la carte relance la recherche.
          reportError(error);
        }
      }
    }
  }

  function clear() {
    for (const url of imagesRef.current.keys()) URL.revokeObjectURL(url);
    imagesRef.current.clear();
    setPhotos([]);
    setAdded([]);
    setDismissed(new Set());
    setRemoved(new Set());
    setCorrected(new Map());
    setSingles([]);
    setFromSets(new Set());
  }

  /** Met une partie d'extension dans le lot ; `excluded` en sort, pour corriger un ajout précédent. */
  function addFromSet(included: PrintingDTO[], excluded: PrintingDTO[]) {
    const alone = new Set(singles.map(({ printingId }) => printingId));
    setFromSets((current) => {
      const next = new Set(current);
      for (const { id } of excluded) next.delete(id);
      for (const { id } of included) if (!alone.has(id)) next.add(id);
      return next;
    });
  }

  function dropFromSets(printingId: string) {
    setFromSets((current) => new Set([...current].filter((id) => id !== printingId)));
  }

  function removeUnpictured(id: string) {
    setSingles((current) => current.filter((single) => single.id !== id));
    dropFromSets(id);
  }

  /** Retire une carte d'une photo ; venue aussi d'une extension entière, elle ne doit pas revenir par là. */
  function remove(id: string) {
    setRemoved((current) => new Set(current).add(id));
    const card = cards.find((entry) => entry.id === id);
    if (card) dropFromSets(card.printing.id);
  }

  /** Retire les cartes déjà comptées sur une autre photo. */
  function removeRepeated() {
    setRemoved((current) => new Set([...current, ...repeatedCards(cards)]));
  }

  /** Tirages qui ressemblent à la carte d'un endroit de la photo ; cherchés une seule fois par cadre. */
  function suggest(photo: AnalysedPhoto, quad: Quad): Promise<SpotSuggestion> {
    const known = suggestionsRef.current.get(quad);
    if (known) return known;
    const suggestion = searchSpot(photo, quad);
    suggestionsRef.current.set(quad, suggestion);
    // L'erreur elle-même est traitée par l'appelant.
    suggestion.catch(() => suggestionsRef.current.delete(quad));
    return suggestion;
  }

  async function searchSpot(photo: AnalysedPhoto, quad: Quad): Promise<SpotSuggestion> {
    const controller = (abortRef.current ??= new AbortController());
    recognizerRef.current ??= createPhotoRecognizer();
    // La copie affichée ne contient que la partie analysée, à une autre échelle que la photo d'origine.
    const scale = photo.previewWidth / photo.width;
    const inPreview = quad.map(({ x, y }) => ({ x: x * scale, y: (y - photo.rows.top) * scale })) as Quad;
    const { crop, images } = await recognizerRef.current.suggest(photo.preview, inPreview, controller.signal);
    const byImage = new Map(catalog?.printings.map((printing) => [printing.imagePath?.split("/").pop(), printing]));
    return { cropUrl: keepUrl(crop), printings: images.flatMap((image) => byImage.get(image) ?? []) };
  }

  /** Envoie la bonne réponse d'une carte montrée sur la photo, si le membre l'accepte. */
  function share(id: string, foundPrintingId: string | null, correctPrintingId: string, cropUrl: string | null) {
    const crop = cropUrl ? imagesRef.current.get(cropUrl) : undefined;
    if (shareCorrections && crop) sendCorrection({ id, foundPrintingId, correctPrintingId }, crop);
  }

  /** Remplace une carte mal reconnue. */
  function choose(id: string, printingId: string) {
    setCorrected((current) => new Map(current).set(id, printingId));
    const card = cards.find((entry) => entry.id === id);
    if (card) share(id, card.foundId, printingId, card.cropUrl);
  }

  /** Ajoute une carte ratée ; renvoie son identifiant. */
  function add(photo: AnalysedPhoto, printingId: string, quad: Quad | null, cropUrl: string | null): string {
    const id = crypto.randomUUID();
    setAdded((current) => [...current, { id, photoId: photo.id, printingId, quad, cropUrl }]);
    share(id, null, printingId, cropUrl);
    return id;
  }

  return {
    photos,
    cards,
    missed,
    progress,
    waiting: waiting.length,
    analyse,
    retry: () => analyse([]),
    clear,
    suggest,
    add,
    dropPhoto: (id: string) => setPhotos((current) => current.filter((photo) => photo.id !== id)),
    dismiss: (id: string) => setDismissed((current) => new Set(current).add(id)),
    remove,
    removeRepeated,
    unpictured,
    addFromSet,
    addSingle: (printingId: string) => setSingles((current) => [...current, { id: crypto.randomUUID(), printingId }]),
    removeUnpictured,
    choose,
  };
}
