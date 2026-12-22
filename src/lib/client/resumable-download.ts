/** Essais d'affilée sans recevoir un seul octet avant d'abandonner. */
const MAX_IDLE_ATTEMPTS = 4;
/** Connexion mobile perdue : le navigateur attend parfois indéfiniment sans signaler d'erreur. */
const STALL_MS = 15_000;
const RETRY_DELAY_MS = 1_000;

type Received = { parts: Uint8Array<ArrayBuffer>[]; size: number; total: number | null; etag: string | null };

const nothing = (): Received => ({ parts: [], size: 0, total: null, etag: null });

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

/** Demande la suite du fichier et la range dans `received`, qui garde ce qui est arrivé même si la connexion coupe. */
async function continueDownload(url: string, received: Received, signal: AbortSignal, onProgress: (share: number) => void): Promise<void> {
  const stalled = new AbortController();
  let timer = setTimeout(() => stalled.abort(new Error("Connexion sans réponse.")), STALL_MS);
  try {
    // If-Range : si le fichier a changé entre-temps, le serveur le renvoie en entier au lieu de la suite.
    const headers: HeadersInit = received.size > 0 && received.etag ? { Range: `bytes=${received.size}-`, "If-Range": received.etag } : {};
    const response = await fetch(url, { headers, signal: AbortSignal.any([signal, stalled.signal]) });
    if (!response.ok || !response.body) throw new Error(`Téléchargement refusé (${response.status}).`);
    if (response.status !== 206) {
      Object.assign(received, nothing(), {
        total: Number(response.headers.get("content-length")) || null,
        etag: response.headers.get("etag"),
      });
    }
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      clearTimeout(timer);
      timer = setTimeout(() => stalled.abort(new Error("Connexion sans réponse.")), STALL_MS);
      received.parts.push(value);
      received.size += value.length;
      if (received.total) onProgress(received.size / received.total);
    }
    if (received.total && received.size < received.total) throw new Error("Téléchargement incomplet.");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Télécharge un gros fichier sur une connexion mobile instable : après une coupure, reprend là où elle a eu lieu.
 * Échoue seulement si plusieurs essais de suite ne reçoivent rien.
 */
export async function downloadResumable(url: string, signal: AbortSignal, onProgress: (share: number) => void): Promise<ArrayBuffer> {
  const received = nothing();
  for (let idle = 0; ; ) {
    const before = received.size;
    try {
      await continueDownload(url, received, signal, onProgress);
      return await new Blob(received.parts).arrayBuffer();
    } catch (error) {
      if (signal.aborted) throw error;
      idle = received.size > before ? 0 : idle + 1;
      if (idle >= MAX_IDLE_ATTEMPTS) throw error;
      await wait(RETRY_DELAY_MS, signal);
    }
  }
}
