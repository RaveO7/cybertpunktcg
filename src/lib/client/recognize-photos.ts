import { photoRows, type RowRange } from "@/lib/card-recognition/crop";
import { type Quad, quadBounds } from "@/lib/card-recognition/geometry";
import type { DetectedCard } from "@/lib/card-recognition/recognize";
import type { GrayImage } from "@/lib/card-recognition/sift";
import type { RecognitionReply } from "@/lib/client/recognition-worker";

/** Carte trouvée, avec son morceau de photo : 57 cartes affichées ne redemandent pas la photo entière à chaque fois. */
export type PhotoCard = DetectedCard & { crop: Blob };

/** « unreadable » : fichier que le navigateur ne sait pas ouvrir ; « failed » : analyse impossible (réseau, mémoire). */
export type PhotoResult =
  | {
      status: "ok";
      /**
       * Copie de la partie analysée (`rows`), à afficher : plusieurs photos d'origine épuisent la mémoire d'un
       * téléphone, qui les affiche alors vides ou coupées.
       */
      preview: Blob;
      width: number;
      /** Partie analysée, sans les marges d'une capture d'écran. */
      rows: RowRange;
      /** Coins en pixels de la photo d'origine. */
      cards: PhotoCard[];
    }
  | { status: "unreadable" }
  | { status: "failed" };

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
function openPhoto(file: File): Promise<HTMLImageElement | null> {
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
  const data = new Float32Array(pixels.width * pixels.height);
  for (let i = 0; i < data.length; i++) {
    data[i] = (0.299 * pixels.data[4 * i] + 0.587 * pixels.data[4 * i + 1] + 0.114 * pixels.data[4 * i + 2]) / 255;
  }
  return { gray: { width: pixels.width, height: pixels.height, data }, preview, rows: { top, height: kept }, ratio, width };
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

function askWorker(worker: Worker, gray: GrayImage, signal: AbortSignal): Promise<DetectedCard[]> {
  return new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    worker.onmessage = ({ data }: MessageEvent<RecognitionReply>) => {
      if (data.status === "ok") resolve(data.cards);
      else reject(new Error(data.message));
    };
    worker.onerror = (event) => reject(new Error(event.message));
    worker.postMessage(gray, [gray.data.buffer]);
  });
}

async function analysePhoto(worker: Worker, photo: HTMLImageElement, target: number, signal: AbortSignal): Promise<PhotoResult> {
  const { gray, preview, rows, ratio, width } = await preparePhoto(photo, target);
  const detected = await askWorker(worker, gray, signal);
  const cards: PhotoCard[] = [];
  for (const card of detected) {
    const quad = card.quad.map(({ x, y }) => ({ x: x / ratio, y: y / ratio + rows.top })) as Quad;
    cards.push({ ...card, quad, crop: await cropCard(photo, quad) });
  }
  return { status: "ok", preview, width, rows, cards };
}

export type PhotoRecognizer = {
  /** Reconnaît les photos l'une après l'autre, sans les envoyer : une photo illisible n'arrête pas les suivantes. */
  recognize: (files: File[], signal: AbortSignal, onPhoto: (file: File, result: PhotoResult) => void) => Promise<void>;
  close: () => void;
};

/**
 * Un seul worker pour toute la visite : des photos ajoutées après coup ne retéléchargent pas les empreintes et
 * ne réservent pas une seconde fois la mémoire de l'analyse. Il n'est remplacé qu'après un échec.
 */
export function createPhotoRecognizer(): PhotoRecognizer {
  let worker: Worker | null = null;
  const close = () => {
    worker?.terminate();
    worker = null;
  };

  async function recognizePhoto(file: File, signal: AbortSignal): Promise<PhotoResult> {
    const photo = await openPhoto(file);
    if (!photo) return { status: "unreadable" };
    for (const target of [TARGET_PIXELS, RETRY_PIXELS]) {
      try {
        worker ??= new Worker(new URL("./recognition-worker.ts", import.meta.url), { type: "module" });
        return await analysePhoto(worker, photo, target, signal);
      } catch (error) {
        close();
        if (signal.aborted) break;
        // Remontée au suivi des erreurs du site (écouteur « error » d'installErrorReporting).
        reportError(error);
      }
    }
    return { status: "failed" };
  }

  return {
    async recognize(files, signal, onPhoto) {
      for (const file of files) {
        const result = await recognizePhoto(file, signal);
        if (signal.aborted) return;
        onPhoto(file, result);
      }
    },
    close,
  };
}
