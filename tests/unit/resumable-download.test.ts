import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadResumable } from "@/lib/client/resumable-download";

const FILE = Uint8Array.from({ length: 100 }, (_, i) => i);

/** Réponse qui coupe après `sent` octets, ou va au bout. */
function answer(from: number, sent: number | null, etag = '"a"') {
  const end = sent === null ? FILE.length : from + sent;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (from < end) controller.enqueue(FILE.slice(from, end));
      from = end;
      if (sent === null) controller.close();
      else controller.error(new TypeError("network error"));
    },
  }, { highWaterMark: 0 });
  return new Response(body, { status: from > 0 ? 206 : 200, headers: { etag, "content-length": String(FILE.length - from) } });
}

const fetchMock = vi.fn<typeof fetch>();
const rangeOf = (call: number) => new Headers(fetchMock.mock.calls[call][1]?.headers).get("range");

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

async function run(signal = new AbortController().signal) {
  const progress: number[] = [];
  const result = downloadResumable("/fichier.bin", signal, (share) => progress.push(share)).then(
    (bytes) => ({ bytes: new Uint8Array(bytes), progress }),
    (error: unknown) => ({ error, progress }),
  );
  await vi.runAllTimersAsync();
  return result;
}

describe("downloadResumable", () => {
  it("reprend après une coupure là où elle a eu lieu", async () => {
    fetchMock.mockResolvedValueOnce(answer(0, 40)).mockResolvedValueOnce(answer(40, 30)).mockResolvedValueOnce(answer(70, null));
    expect(await run()).toEqual({ bytes: FILE, progress: [0.4, 0.7, 1] });
    expect([rangeOf(0), rangeOf(1), rangeOf(2)]).toEqual([null, "bytes=40-", "bytes=70-"]);
  });

  it("recommence si le fichier a changé entre-temps", async () => {
    fetchMock.mockResolvedValueOnce(answer(0, 40)).mockResolvedValueOnce(answer(0, null, '"b"'));
    expect(await run()).toMatchObject({ bytes: FILE });
  });

  it("abandonne après plusieurs essais sans rien recevoir", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await run()).toMatchObject({ error: new TypeError("Failed to fetch") });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("relance une connexion qui ne répond plus", async () => {
    fetchMock
      .mockImplementationOnce((_, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason))))
      .mockResolvedValueOnce(answer(0, null));
    expect(await run()).toMatchObject({ bytes: FILE });
  });

  it("s'arrête quand la page est quittée", async () => {
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(() => {
      controller.abort();
      return Promise.reject(controller.signal.reason);
    });
    expect(await run(controller.signal)).toHaveProperty("error");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
