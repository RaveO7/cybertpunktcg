"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type Quad, quadBounds, visibleShare } from "@/lib/card-recognition/geometry";
import { selectPrintings } from "@/lib/card-recognition/select-printings";
import { sendCorrection } from "@/lib/client/card-corrections";
import { copyPhotos } from "@/lib/client/copy-photos";
import { createPhotoRecognizer, type PhotoCard, type PhotoRecognizer, type PhotoResult } from "@/lib/client/recognize-photos";
import type { CatalogDTO, PrintingDTO } from "@/lib/types";
import { CUT_SHARE, dropCutRepeats } from "./cut-repeats";
import { dropRetried } from "./drop-retried";
import { repeatedCopies } from "./same-copies";
import type { Lot } from "./use-listing";

type Recognized = Extract<PhotoResult, { status: "ok" }>;
type CardWithUrl = PhotoCard & { cropUrl: string };

/** Photos choisies par l'utilisateur ; celles d'une annonce portent l'identifiant de l'annonce. */
const OWN_PHOTOS: Lot = { source: "", announced: null };

export type AnalysedPhoto = { id: string; name: string } & Lot & Omit<Recognized, "cards" | "missed"> & {
    url: string;
    cards: CardWithUrl[];
    missed: { quad: Quad; cropUrl: string }[];
  };
type RejectedPhoto = { id: string; name: string } & (Exclude<PhotoResult, Recognized> | { status: "unavailable"; reason: string });
export type EvaluatedPhotoState = AnalysedPhoto | RejectedPhoto;

export type EvaluatedCard = {
  id: string;
  photoId: string;
  /** Annonce de la photo ; vide : photos choisies par l'utilisateur. */
  source: string;
  /** Carte déjà comptée sur une autre photo : celle qui compte, dont elle porte le numéro. */
  repeatOf: string | null;
  /** Tirages que la photo ne départage pas de celui choisi. */
  lookalikes: ReadonlySet<string>;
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
type AddedCard = {
  id: string;
  photoId: string;
  printingId: string;
  quad: Quad | null;
  cropUrl: string | null;
  /** Carte non reconnue qu'elle remplace, même si son cadre a été redimensionné. */
  missedId: string | null;
};

/** Carte du lot ajoutée sans photo. */
export type UnpicturedCard = { id: string; printing: PrintingDTO };

/** Carte vue sur une photo mais pas reconnue : à identifier. */
export type MissedCard = { id: string; photoId: string; quad: Quad; cropUrl: string };

/** Carte montrée du doigt : son morceau de photo et les tirages qui lui ressemblent. */
export type SpotSuggestion = { cropUrl: string; printings: PrintingDTO[] };

/** Téléchargement des cartes connues (`share` : part reçue), puis analyse des photos. */
type Progress = { step: "download"; share: number } | { step: "photos"; done: number; total: number };

/**
 * Cartes vues sur plusieurs photos : « auto » reconnaît un même exemplaire, « each » les compte à chaque photo,
 * « once » une seule fois.
 */
type RepeatMode = "auto" | "each" | "once";

/** Cadre de la partie analysée, dans le repère des coins des cartes. */
const frameOf = ({ width, rows }: AnalysedPhoto) => ({ left: 0, width, ...rows });

const framesOf = (photos: EvaluatedPhotoState[]) =>
  new Map(photos.flatMap((photo) => (photo.status === "ok" ? [[photo.id, frameOf(photo)] as const] : [])));

/** Largeur du cadre d'une carte montrée du doigt : celle des cartes voisines, sinon un cinquième de la photo. */
export function usualCardWidth(photo: AnalysedPhoto): number {
  const widths = photo.cards.map(({ quad }) => quadBounds(quad).width).sort((a, b) => a - b);
  return widths[widths.length >> 1] ?? photo.width / 5;
}

/**
 * Photos analysées et cartes trouvées, gardées dans la page seulement. Le morceau de photo d'une carte corrigée est
 * envoyé, sans compte, pour améliorer la reconnaissance.
 */
export function useEvaluation(catalog: CatalogDTO | null) {
  const [photos, setPhotos] = useState<EvaluatedPhotoState[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  /** Photos choisies, gardées quand la connexion a empêché leur analyse. */
  const [waiting, setWaiting] = useState<{ file: File; lot: Lot }[]>([]);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>("auto");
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

  const pictured = useMemo<EvaluatedCard[]>(() => {
    if (!catalog) return [];
    const printings = new Map(catalog.printings.map((printing) => [printing.id, printing]));
    // Par lot et non par photo : les cartes bien lues d'une photo renseignent sur l'extension de celles d'une autre.
    const seen = photos.flatMap((photo) => (photo.status === "ok" ? photo.cards.map((card, i) => ({ ...card, id: `${photo.id}:${i}`, photo })) : []));
    const lots = new Map(seen.map(({ photo }) => [photo.source, photo.announced]));
    const recognized = [...lots].flatMap(([lot, announced]) => {
      return selectPrintings(seen.filter(({ photo }) => photo.source === lot), catalog.printings, announced).map(({ card: { id, photo, quad, cropUrl }, printing, uncertain, lookalikes }) => ({
        id,
        photoId: photo.id,
        source: photo.source,
        printing,
        foundId: printing.id,
        uncertain,
        lookalikes,
        quad,
        cropUrl,
        visible: visibleShare(quad, frameOf(photo)),
      }));
    });
    const counted = dropCutRepeats(recognized);
    const all = photos.flatMap((photo): Omit<EvaluatedCard, "number" | "repeatOf">[] => {
      if (photo.status !== "ok") return [];
      const { source } = photo;
      const found = counted.filter(({ photoId }) => photoId === photo.id).map(({ visible: _visible, ...card }) => card);
      const byHand = added.flatMap(({ id, photoId, printingId, quad, cropUrl }) => {
        const printing = photoId === photo.id ? printings.get(printingId) : undefined;
        return printing ? [{ id, photoId, source, printing, foundId: null, uncertain: false, lookalikes: new Set<string>(), quad, cropUrl }] : [];
      });
      return [...found, ...byHand];
    });
    const shown = all
      .filter((card) => !removed.has(card.id))
      .map((card) => {
        const chosen = printings.get(corrected.get(card.id) ?? "");
        return chosen ? { ...card, printing: chosen, uncertain: false, lookalikes: new Set<string>() } : card;
      });
    const repeats = repeatMode === "each" ? new Map<string, string>() : repeatedCopies(shown, framesOf(photos), repeatMode === "once");
    // Numérotées dans l'ordre où on les voit, même si c'est une autre photo qui compte.
    const numbered = [...new Set(shown.map(({ id }) => repeats.get(id) ?? id))];
    const numbers = new Map(numbered.map((id, i) => [id, i + 1]));
    return shown.map((card) => {
      const repeatOf = repeats.get(card.id) ?? null;
      return { ...card, repeatOf, number: numbers.get(repeatOf ?? card.id)! };
    });
  }, [catalog, photos, added, removed, corrected, repeatMode]);
  /** Cartes comptées ; les autres de `pictured` ne servent qu'à les montrer sur leur photo. */
  const cards = useMemo(() => pictured.filter(({ repeatOf }) => repeatOf === null), [pictured]);
  /** Cartes en moins si l'utilisateur dit que toutes les photos montrent les mêmes. */
  const repeats = useMemo(() => repeatedCopies(cards, framesOf(photos), true).size, [cards, photos]);

  const unpictured = useMemo<UnpicturedCard[]>(() => {
    if (!catalog) return [];
    const printings = new Map(catalog.printings.map((printing) => [printing.id, printing]));
    const onPhotos = new Set(cards.map(({ printing }) => printing.id));
    const setEntries = [...fromSets].filter((id) => !onPhotos.has(id)).map((printingId) => ({ id: printingId, printingId }));
    return [...singles, ...setEntries].flatMap(({ id, printingId }) => {
      const printing = printings.get(printingId);
      return printing ? [{ id, printing }] : [];
    });
  }, [catalog, cards, singles, fromSets]);

  const identified = new Set(added.filter(({ id }) => !removed.has(id)).map(({ missedId }) => missedId));
  const analysedPhotos = photos.filter((photo) => photo.status === "ok");
  // Un bout de carte au bord d'une photo est illisible, et la carte est presque toujours entière sur une autre.
  const isCutScrap = (photo: AnalysedPhoto, quad: Quad) =>
    visibleShare(quad, frameOf(photo)) < CUT_SHARE && analysedPhotos.some(({ id, source }) => source === photo.source && id !== photo.id);
  const missed = photos.flatMap((photo): MissedCard[] =>
    photo.status === "ok"
      ? photo.missed
          .map((spot, i) => ({ id: `${photo.id}:missed:${i}`, photoId: photo.id, ...spot }))
          .filter(({ id, quad }) => !dismissed.has(id) && !identified.has(id) && !isCutScrap(photo, quad))
      : [],
  );

  function keepUrl(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    imagesRef.current.set(url, blob);
    return url;
  }

  /** Analyse des photos ; `lot` : annonce d'où elles viennent. */
  async function analyse(chosen: File[], lot = OWN_PHOTOS) {
    const controller = (abortRef.current ??= new AbortController());
    setProgress({ step: "download", share: 0 });
    const copies = await copyPhotos(chosen);
    if (controller.signal.aborted) return;
    const lost = copies.flatMap((copy): RejectedPhoto[] => (copy.status === "ok" ? [] : [{ id: crypto.randomUUID(), ...copy }]));
    // Une photo en échec choisie de nouveau remplace son échec, qui sinon resterait compté.
    const names = chosen.map(({ name }) => name);
    setPhotos((current) => [...dropRetried(current, names), ...lost]);
    const files = [...waiting, ...copies.flatMap((copy) => (copy.status === "ok" ? [{ file: copy.file, lot }] : []))];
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
      const lots = new Map(files.map((entry) => [entry.file, entry.lot]));
      await recognizer.recognize([...lots.keys()], controller.signal, (file, result) => {
        const base = { id: crypto.randomUUID(), name: file.name };
        const photo: EvaluatedPhotoState =
          result.status === "ok"
            ? {
                ...base,
                ...result,
                ...lots.get(file)!,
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
    setRepeatMode("auto");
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

  /** La carte et ses autres apparitions déjà comptées avec elle : une seule vraie carte, corrigée ou retirée partout. */
  function sameCard(id: string): string[] {
    const counted = pictured.find((card) => card.id === id)?.repeatOf ?? id;
    return [counted, ...pictured.filter(({ repeatOf }) => repeatOf === counted).map((card) => card.id)];
  }

  /** Retire une carte d'une photo ; venue aussi d'une extension entière, elle ne doit pas revenir par là. */
  function remove(id: string) {
    setRemoved((current) => new Set([...current, ...sameCard(id)]));
    const card = pictured.find((entry) => entry.id === id);
    if (card) dropFromSets(card.printing.id);
  }

  /** Compte moins de doubles : d'abord ceux que l'application reconnaît, puis tous ceux des autres photos. */
  function countRepeatsOnce() {
    const found = repeatMode === "each" && repeatedCopies(pictured, framesOf(photos), false).size > 0;
    setRepeatMode(found ? "auto" : "once");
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

  /** Envoie la bonne réponse d'une carte montrée sur la photo, pour améliorer la reconnaissance. */
  function share(id: string, foundPrintingId: string | null, correctPrintingId: string, cropUrl: string | null) {
    const crop = cropUrl ? imagesRef.current.get(cropUrl) : undefined;
    if (crop) sendCorrection({ id, foundPrintingId, correctPrintingId }, crop);
  }

  /** Remplace une carte mal reconnue. */
  function choose(id: string, printingId: string) {
    setCorrected((current) => new Map([...current, ...sameCard(id).map((same) => [same, printingId] as const)]));
    const card = pictured.find((entry) => entry.id === id);
    if (card) share(id, card.foundId, printingId, card.cropUrl);
  }

  /** Ajoute une carte ratée ; renvoie son identifiant. */
  function add(photo: AnalysedPhoto, printingId: string, quad: Quad | null, cropUrl: string | null, missedId: string | null): string {
    const id = crypto.randomUUID();
    setAdded((current) => [...current, { id, photoId: photo.id, printingId, quad, cropUrl, missedId }]);
    share(id, null, printingId, cropUrl);
    // Choisie par son nom avant la fin de la recherche : son morceau de photo arrive ensuite.
    if (quad && !cropUrl) {
      suggest(photo, quad).then((late) => {
        setAdded((current) => current.map((card) => (card.id === id ? { ...card, cropUrl: late.cropUrl } : card)));
        share(id, null, printingId, late.cropUrl);
      }, reportError);
    }
    return id;
  }

  return {
    photos,
    cards,
    pictured,
    repeats,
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
    countRepeatsOnce,
    countEachPhoto: () => setRepeatMode("each"),
    unpictured,
    addFromSet,
    addSingle: (printingId: string) => setSingles((current) => [...current, { id: crypto.randomUUID(), printingId }]),
    removeUnpictured,
    choose,
  };
}
