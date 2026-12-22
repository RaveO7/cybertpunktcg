import { describe, expect, it } from "vitest";
import { dropRetried } from "@/components/evaluation/drop-retried";

const photo = (id: number, name: string, status: string) => ({ id, name, status });
const ids = (photos: { id: number }[]) => photos.map(({ id }) => id);

describe("dropRetried", () => {
  it("retire l'échec de la photo choisie de nouveau, garde les autres échecs", () => {
    const photos = [photo(1, "a.jpg", "unavailable"), photo(2, "b.jpg", "failed")];
    expect(ids(dropRetried(photos, ["a.jpg", "c.jpg"]))).toEqual([2]);
  });

  it("garde une photo déjà analysée du même nom", () => {
    expect(ids(dropRetried([photo(1, "a.jpg", "ok")], ["a.jpg"]))).toEqual([1]);
  });

  it("retire un seul échec par photo choisie quand les noms sont identiques", () => {
    const photos = [photo(1, "image.jpg", "unavailable"), photo(2, "image.jpg", "unavailable")];
    expect(ids(dropRetried(photos, ["image.jpg"]))).toEqual([2]);
    expect(ids(dropRetried(photos, ["image.jpg", "image.jpg"]))).toEqual([]);
  });
});
