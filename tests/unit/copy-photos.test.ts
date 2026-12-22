import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyPhotos } from "@/lib/client/copy-photos";

const reported = vi.fn();
const refusal = () => new DOMException("Lecture refusée.", "NotReadableError");

/** Photo dont les `refused` premières lectures échouent, formulaire compris. */
function photo(refused: number): File {
  const file = new File(["carte"], "lot.jpg", { type: "image/jpeg" });
  let reads = 0;
  const read = () => (++reads <= refused ? Promise.reject(refusal()) : Promise.resolve(new TextEncoder().encode("carte").buffer));
  return Object.assign(file, { arrayBuffer: read });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("reportError", reported);
  // Formulaire refusé lui aussi : son contournement se vérifie dans un vrai navigateur (tests/e2e/evaluation.spec.ts).
  vi.spyOn(Response.prototype, "formData").mockRejectedValue(new TypeError("Failed to fetch"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  reported.mockReset();
});

describe("copyPhotos", () => {
  it("réessaie après un refus passager, sans le signaler", async () => {
    const copies = copyPhotos([photo(2)]);
    await vi.runAllTimersAsync();
    const [copy] = await copies;
    expect(copy.status === "ok" && (await copy.file.text())).toBe("carte");
    expect(reported).not.toHaveBeenCalled();
  });

  it("signale un refus qui dure, avec sa vraie cause, sans arrêter les autres photos", async () => {
    const copies = copyPhotos([photo(Infinity), photo(0)]);
    await vi.runAllTimersAsync();
    expect(await copies).toMatchObject([
      { status: "unavailable", name: "lot.jpg", reason: "NotReadableError : Lecture refusée." },
      { status: "ok" },
    ]);
    expect(reported).toHaveBeenCalledOnce();
  });
});
