import { photoRows, type RowRange } from "@/lib/card-recognition/crop";
import type { Quad } from "@/lib/card-recognition/geometry";
import type { DetectedCard } from "@/lib/card-recognition/recognize";
import type { GrayImage } from "@/lib/card-recognition/sift";
import type { RecognitionReply } from "@/lib/client/recognition-worker";

/** « unreadable » : fichier que le navigateur ne sait pas ouvrir ; « failed » : analyse impossible (réseau, mémoire). */
export type PhotoResult =
  | {
      status: "ok";
      width: number;
      /** Partie analysée, sans les marges d'une capture d'écran. */
      rows: RowRange;
      /** Coins en pixels de la photo d'origine. */
      cards: DetectedCard[];
    }
  | { status: "unreadable" }
  | { status: "failed" };

/** Pixels analysés : assez pour lire 16 cartes sur une photo, sans épuiser la mémoire d'un téléphone. */
const TARGET_PIXELS = 5_000_000;
/** Au-delà, agrandir une petite image n'apporte plus de détail. */
const MAX_ENLARGEMENT = 2.4;

type Prepared = { gray: GrayImage; rows: RowRange; ratio: number; width: number };

function drawPixels(photo: HTMLImageElement, top: number, height: number, ratio: number): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(photo.naturalWidth * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas indisponible.");
  context.imageSmoothingQuality = "high";
  context.drawImage(photo, 0, top, photo.naturalWidth, height, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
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

function preparePhoto(photo: HTMLImageElement): Prepared {
  const { naturalWidth: width, naturalHeight: height } = photo;
  const overview = Math.min(1, Math.sqrt(TARGET_PIXELS / (width * height)));
  const small = drawPixels(photo, 0, height, overview);
  const found = photoRows(small.data, small.width, small.height);
  const top = Math.floor(found.top / overview);
  const kept = Math.min(height - top, Math.ceil(found.height / overview));
  const ratio = Math.min(MAX_ENLARGEMENT, Math.sqrt(TARGET_PIXELS / (width * kept)));
  const pixels = drawPixels(photo, top, kept, ratio);
  const data = new Float32Array(pixels.width * pixels.height);
  for (let i = 0; i < data.length; i++) {
    data[i] = (0.299 * pixels.data[4 * i] + 0.587 * pixels.data[4 * i + 1] + 0.114 * pixels.data[4 * i + 2]) / 255;
  }
  return { gray: { width: pixels.width, height: pixels.height, data }, rows: { top, height: kept }, ratio, width };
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

async function recognizePhoto(worker: Worker, file: File, signal: AbortSignal): Promise<PhotoResult> {
  const photo = await openPhoto(file);
  if (!photo) return { status: "unreadable" };
  try {
    const { gray, rows, ratio, width } = preparePhoto(photo);
    const cards = await askWorker(worker, gray, signal);
    const place = (quad: Quad) => quad.map(({ x, y }) => ({ x: x / ratio, y: y / ratio + rows.top })) as Quad;
    return { status: "ok", width, rows, cards: cards.map((card) => ({ ...card, quad: place(card.quad) })) };
  } catch (error) {
    // Remontée au suivi des erreurs du site (écouteur « error » d'installErrorReporting).
    if (!signal.aborted) reportError(error);
    return { status: "failed" };
  }
}

/** Reconnaît les photos l'une après l'autre, sans les envoyer : une photo illisible n'arrête pas les suivantes. */
export async function recognizePhotos(files: File[], signal: AbortSignal, onPhoto: (file: File, result: PhotoResult) => void): Promise<void> {
  const worker = new Worker(new URL("./recognition-worker.ts", import.meta.url), { type: "module" });
  try {
    for (const file of files) {
      const result = await recognizePhoto(worker, file, signal);
      if (signal.aborted) return;
      onPhoto(file, result);
    }
  } finally {
    worker.terminate();
  }
}
