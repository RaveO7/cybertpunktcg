import { BLURRY_CARD_NET_URL, NET_HEIGHT, NET_WIDTH } from "@/lib/card-recognition/blurry-card-net";
import { photoRows, type RowRange } from "@/lib/card-recognition/crop";
import { CARD_HEIGHT, quartersToUpright, type Quad, quadBounds, quadCenter } from "@/lib/card-recognition/geometry";
import { FINGERPRINTS_URL } from "@/lib/card-recognition/fingerprints";
import { inReadingOrder } from "@/lib/card-recognition/reading-order";
import { LANGUAGE_NET_URL, NUMBER_NET_URL, STAMP_NET_URL } from "@/lib/card-recognition/read-edition";
import type { DetectedCard } from "@/lib/card-recognition/recognize";
import type { GrayImage } from "@/lib/card-recognition/sift";
import type { KnownCards, KnownCardsMessage, ReadSpot, ReadyReply, RecognitionReply, RecognitionRequest } from "@/lib/client/recognition-worker";
import { downloadResumable } from "@/lib/client/resumable-download";
import { OFFLINE_STATIC_CACHE } from "@/lib/offline";

/** Carte trouvée, avec son morceau de photo : 57 cartes affichées ne redemandent pas la photo entière à chaque fois. */
export type PhotoCard = DetectedCard & { crop: Blob };

/** « unreadable » : fichier que le navigateur ne sait pas ouvrir ; « failed » : analyse impossible (mémoire, le plus souvent). */
export type PhotoResult =
  | {
      status: "ok";
      /**
       * Copie de la partie analysée (`rows`), à afficher : plusieurs photos d'origine épuisent la mémoire d'un
       * téléphone, qui les affiche alors vides ou coupées.
       */
      preview: Blob;
      previewWidth: number;
      width: number;
      /** Partie analysée, sans les marges d'une capture d'écran. */
      rows: RowRange;
      /** Coins en pixels de la photo d'origine. */
      cards: PhotoCard[];
      /** Cartes vues mais pas reconnues, à identifier par l'utilisateur. */
      missed: { quad: Quad; crop: Blob }[];
    }
  | { status: "unreadable"; reason: string }
  | { status: "failed"; reason: string };

/** Pixels analysés : assez pour lire 16 cartes sur une photo, sans épuiser la mémoire d'un téléphone. */
const TARGET_PIXELS = 5_000_000;
/** Second essai après un échec, le plus souvent un manque de mémoire : moins précis, mais presque toujours possible. */
const RETRY_PIXELS = 2_000_000;
/** Au-delà, agrandir une petite image n'apporte plus de détail. */
const MAX_ENLARGEMENT = 2.4;

type Prepared = { gray: GrayImage; preview: Blob; rows: RowRange; ratio: number; width: number };

function drawPhoto(photo: HTMLImageElement, top: number, height: number, ratio: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(photo.naturalWidth * ratio);
  canvas.height = Math.round(height * ratio);
  const context = contextOf(canvas);
  context.imageSmoothingQuality = "high";
  context.drawImage(photo, 0, top, photo.naturalWidth, height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas indisponible.");
  return context;
}

function readPixels(canvas: HTMLCanvasElement): ImageData {
  return contextOf(canvas).getImageData(0, 0, canvas.width, canvas.height);
}

/** Rend tout de suite la mémoire du canvas : Safari la garde sinon longtemps, et refuse les suivants. */
function release(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Copie de la photo impossible."))), "image/jpeg", 0.85);
  });
}

/** Par une balise image, et non createImageBitmap, qui refuse un JPEG tronqué (capture mal enregistrée) pourtant affichable. */
function openPhoto(file: Blob): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const photo = new Image();
    const finish = (result: HTMLImageElement | null) => {
      URL.revokeObjectURL(url);
      resolve(result);
    };
    photo.onload = () => finish(photo);
    photo.onerror = () => finish(null);
    photo.src = url;
  });
}

function toGray({ width, height, data: pixels }: ImageData): GrayImage {
  const data = new Float32Array(width * height);
  for (let i = 0; i < data.length; i++) data[i] = (0.299 * pixels[4 * i] + 0.587 * pixels[4 * i + 1] + 0.114 * pixels[4 * i + 2]) / 255;
  return { width, height, data };
}

async function preparePhoto(photo: HTMLImageElement, target: number): Promise<Prepared> {
  const { naturalWidth: width, naturalHeight: height } = photo;
  const overview = Math.min(1, Math.sqrt(target / (width * height)));
  const overviewCanvas = drawPhoto(photo, 0, height, overview);
  const small = readPixels(overviewCanvas);
  release(overviewCanvas);
  const found = photoRows(small.data, small.width, small.height);
  const top = Math.floor(found.top / overview);
  const kept = Math.min(height - top, Math.ceil(found.height / overview));
  const ratio = Math.min(MAX_ENLARGEMENT, Math.sqrt(target / (width * kept)));
  const canvas = drawPhoto(photo, top, kept, ratio);
  const pixels = readPixels(canvas);
  const preview = await toJpeg(canvas);
  release(canvas);
  return { gray: toGray(pixels), preview, rows: { top, height: kept }, ratio, width };
}

/** Hauteur des morceaux de photo : lisibles côte à côte avec la carte du catalogue. */
const CROP_HEIGHT = 420;

async function cropCard(photo: HTMLImageElement, quad: Quad): Promise<Blob> {
  const { left, top, width, height } = quadBounds(quad);
  const canvas = document.createElement("canvas");
  canvas.height = CROP_HEIGHT;
  canvas.width = Math.max(1, Math.round((width * CROP_HEIGHT) / height));
  const context = contextOf(canvas);
  context.imageSmoothingQuality = "high";
  context.drawImage(photo, left, top, width, height, 0, 0, canvas.width, canvas.height);
  const crop = await toJpeg(canvas);
  release(canvas);
  return crop;
}

/** Le script du worker vient aussi du réseau : sans réponse à ce délai, la connexion est perdue. */
const WORKER_START_MS = 15_000;

/** Worker prêt à analyser. Un échec de chargement n'est signalé qu'une fois, tout de suite : il faut l'écouter dès la création. */
function startWorker(knownCards: KnownCards, signal: AbortSignal): Promise<Worker> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./recognition-worker.ts", import.meta.url), { type: "module" });
    const fail = (reason: unknown) => {
      clearTimeout(timer);
      worker.terminate();
      reject(reason);
    };
    const timer = setTimeout(() => fail(new Error("Analyse non chargée : connexion sans réponse.")), WORKER_START_MS);
    signal.addEventListener("abort", () => fail(signal.reason), { once: true });
    worker.onerror = (event) => fail(new Error(event.message || "Analyse non chargée."));
    worker.onmessage = ({ data }: MessageEvent<ReadyReply | RecognitionReply>) => {
      if (data.status !== "ready") {
        fail(new Error("Analyse d'une ancienne version."));
        return;
      }
      clearTimeout(timer);
      resolve(worker);
    };
    const message: KnownCardsMessage = { kind: "known-cards", ...knownCards };
    worker.postMessage(message);
  });
}

/** Copies des scripts de worker gardées pour le mode hors ligne : l'une d'elles peut lancer une ancienne version. */
async function forgetWorkerScripts() {
  if (!("caches" in window)) return;
  const cache = await caches.open(OFFLINE_STATIC_CACHE);
  const scripts = (await cache.keys()).filter(({ url }) => url.includes("/turbopack-worker-"));
  await Promise.all(scripts.map((script) => cache.delete(script)));
}

function askWorker(worker: Worker, request: RecognitionRequest, signal: AbortSignal): Promise<Exclude<RecognitionReply, { status: "error" }>> {
  return new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    worker.onmessage = ({ data }: MessageEvent<RecognitionReply>) => {
      if (data.status === "error") reject(new Error(data.message));
      else resolve(data);
    };
    worker.onerror = (event) => reject(new Error(event.message));
    worker.postMessage(request, request.kind === "identify" ? [] : [request.image.data.buffer]);
  });
}

/** Second regard sur les cartes ratées : le petit réseau en reconnaît une bonne part. */
async function identifySpots(worker: Worker, photo: HTMLImageElement, missed: ReadSpot[], signal: AbortSignal) {
  const identified: DetectedCard[] = [];
  const unknown: Quad[] = [];
  if (missed.length === 0) return { identified, unknown };
  const spots = missed.map(({ quad, guesses }) => ({ guesses, pixels: drawForNet(photo, quad, quartersToUpright(quad)) }));
  const reply = await askWorker(worker, { kind: "identify", spots }, signal);
  missed.forEach(({ quad }, i) => {
    const matches = reply.status === "identify" ? reply.matches[i] : null;
    if (matches) identified.push({ quad, matches });
    else unknown.push(quad);
  });
  return { identified, unknown };
}

async function analysePhoto(worker: Worker, photo: HTMLImageElement, target: number, signal: AbortSignal): Promise<PhotoResult> {
  const { gray, preview, rows, ratio, width } = await preparePhoto(photo, target);
  const previewWidth = gray.width;
  const reply = await askWorker(worker, { kind: "cards", image: gray }, signal);
  const { cards: detected, missed } = reply.status === "cards" ? reply : { cards: [], missed: [] };
  const inPhoto = (quad: Quad) => quad.map(({ x, y }) => ({ x: x / ratio, y: y / ratio + rows.top })) as Quad;
  const { identified, unknown: spots } = await identifySpots(worker, photo, missed.map((spot) => ({ ...spot, quad: inPhoto(spot.quad) })), signal);
  const cards: PhotoCard[] = [];
  for (const card of inReadingOrder([...detected.map((found) => ({ ...found, quad: inPhoto(found.quad) })), ...identified])) {
    cards.push({ ...card, crop: await cropCard(photo, card.quad) });
  }
  const unknown: { quad: Quad; crop: Blob }[] = [];
  for (const quad of spots) unknown.push({ quad, crop: await cropCard(photo, quad) });
  return { status: "ok", preview, previewWidth, width, rows, cards, missed: unknown };
}

/** Carte montrée du doigt : son morceau de photo et les images qui lui ressemblent, la meilleure d'abord. */
export type Suggestion = { crop: Blob; images: string[] };

/** Largeur d'une carte dans le morceau analysé : une petite carte floue y gagne assez de détails. */
const SPOT_CARD_WIDTH = 440;
/** Marge autour du cadre supposé : le doigt n'est jamais au centre exact. */
const SPOT_MARGIN = 1.6;

/** Morceau de photo autour du cadre supposé ; hors de la photo, il reste noir. */
function drawSpot(photo: HTMLImageElement, quad: Quad): HTMLCanvasElement {
  const bounds = quadBounds(quad);
  const center = quadCenter(quad);
  // Bande visible d'une carte cachée : la taille de la carte se déduit du grand côté.
  const width = Math.max(bounds.width, bounds.height / CARD_HEIGHT);
  const height = Math.max(bounds.height, bounds.width / CARD_HEIGHT);
  const ratio = SPOT_CARD_WIDTH / width;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * SPOT_MARGIN * ratio);
  canvas.height = Math.round(height * SPOT_MARGIN * ratio);
  const context = contextOf(canvas);
  context.imageSmoothingQuality = "high";
  const x = center.x - (width * SPOT_MARGIN) / 2;
  const y = center.y - (height * SPOT_MARGIN) / 2;
  context.drawImage(photo, -x * ratio, -y * ratio, photo.naturalWidth * ratio, photo.naturalHeight * ratio);
  return canvas;
}

/** Carte entière à la taille du petit réseau, tournée de `quarters` quarts de tour, en RVBA. */
function drawForNet(photo: HTMLImageElement, quad: Quad, quarters: number): Uint8ClampedArray {
  const { width, height } = quadBounds(quad);
  const center = quadCenter(quad);
  const [across, down] = quarters % 2 === 0 ? [width, height] : [height, width];
  const ratio = Math.min(NET_WIDTH / across, NET_HEIGHT / down);
  const canvas = document.createElement("canvas");
  canvas.width = NET_WIDTH;
  canvas.height = NET_HEIGHT;
  const context = contextOf(canvas);
  context.imageSmoothingQuality = "high";
  context.translate(NET_WIDTH / 2, NET_HEIGHT / 2);
  context.rotate((quarters * Math.PI) / 2);
  context.scale(ratio, ratio);
  context.drawImage(photo, -center.x, -center.y);
  const { data } = readPixels(canvas);
  release(canvas);
  return data;
}

export type PhotoRecognizer = {
  /** Télécharge tout ce qui sert à l'analyse, une seule fois par visite ; à attendre avant une analyse. */
  load: (signal: AbortSignal, onProgress: (share: number) => void) => Promise<void>;
  /** Reconnaît les photos l'une après l'autre, sans les envoyer : une photo illisible n'arrête pas les suivantes. */
  recognize: (files: File[], signal: AbortSignal, onPhoto: (file: File, result: PhotoResult) => void) => Promise<void>;
  /** Cherche de plus près la carte d'un endroit de la photo ; `quad` en pixels de l'image donnée. */
  suggest: (photo: Blob, quad: Quad, signal: AbortSignal) => Promise<Suggestion>;
  close: () => void;
};

/**
 * Un seul worker pour toute la visite : des photos ajoutées après coup ne retéléchargent pas les empreintes et
 * ne réservent pas une seconde fois la mémoire de l'analyse. Il n'est remplacé qu'après un échec.
 */
export function createPhotoRecognizer(): PhotoRecognizer {
  let worker: Worker | null = null;
  let knownCards: KnownCards | null = null;
  const start = async (signal: AbortSignal) => {
    if (!knownCards) throw new Error("Cartes connues non téléchargées.");
    return (worker ??= await startWorker(knownCards, signal));
  };
  const close = () => {
    worker?.terminate();
    worker = null;
  };
  // Le worker ne répond qu'à une demande à la fois : une carte touchée pendant une analyse attend la photo en cours.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T,>(task: () => Promise<T>): Promise<T> => {
    const next = last.then(task, task);
    last = next;
    return next;
  };

  async function recognizePhoto(file: File, signal: AbortSignal): Promise<PhotoResult> {
    const photo = await openPhoto(file);
    // Taille et type : une photo vide ou mal enregistrée se voit tout de suite.
    if (!photo) return { status: "unreadable", reason: `${file.type || "?"}, ${file.size} o` };
    let reason = "";
    for (const target of [TARGET_PIXELS, RETRY_PIXELS]) {
      try {
        return await analysePhoto(await start(signal), photo, target, signal);
      } catch (error) {
        close();
        if (signal.aborted) break;
        // Remontée au suivi des erreurs du site (écouteur « error » d'installErrorReporting).
        reportError(error);
        reason = error instanceof Error ? error.message : String(error);
      }
    }
    return { status: "failed", reason };
  }

  return {
    async load(signal, onProgress) {
      if (!knownCards) {
        // Progression du seul gros fichier : les autres pèsent dix fois moins.
        const [fingerprints, net, ...editionNets] = await Promise.all([
          downloadResumable(FINGERPRINTS_URL, signal, onProgress),
          downloadResumable(BLURRY_CARD_NET_URL, signal, () => undefined),
          downloadResumable(STAMP_NET_URL, signal, () => undefined),
          downloadResumable(NUMBER_NET_URL, signal, () => undefined),
          downloadResumable(LANGUAGE_NET_URL, signal, () => undefined),
        ]);
        knownCards = { fingerprints, net, editionNets };
      }
      await inTurn(async () => {
        try {
          await start(signal);
        } catch (error) {
          if (signal.aborted) throw error;
          // Juste après une mise à jour, l'ancien service worker (public/sw.js) peut encore répondre.
          await forgetWorkerScripts();
          await start(signal);
        }
      });
    },
    async recognize(files, signal, onPhoto) {
      for (const file of files) {
        const result = await inTurn(() => recognizePhoto(file, signal));
        if (signal.aborted) return;
        onPhoto(file, result);
      }
    },
    suggest: (source, quad, signal) =>
      inTurn(async () => {
        const photo = await openPhoto(source);
        if (!photo) throw new Error("Copie de la photo illisible.");
        const canvas = drawSpot(photo, quad);
        const image = toGray(readPixels(canvas));
        release(canvas);
        const turns = [0, 1, 2, 3].map((quarters) => drawForNet(photo, quad, quarters));
        const crop = await cropCard(photo, quad);
        const reply = await askWorker(await start(signal), { kind: "suggest", image, turns }, signal);
        return { crop, images: reply.status === "suggest" ? reply.images : [] };
      }),
    close,
  };
}
