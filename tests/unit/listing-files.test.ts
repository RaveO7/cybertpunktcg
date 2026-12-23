/** Photos d'une annonce : ordre gardé, photos manquantes comptées. */
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { inBatches } from "../../src/lib/client/in-batches";
import { listingFiles } from "../../src/lib/client/listing-photos";

describe("inBatches", () => {
  it("garde l'ordre, quatre à la fois au plus", async () => {
    let running = 0;
    let most = 0;
    const results = await inBatches([5, 1, 4, 2, 3, 0], async (item, index) => {
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, item));
      running--;
      return `${index}:${item}`;
    });
    assert.deepEqual(results, ["0:5", "1:1", "2:4", "3:2", "4:3", "5:0"]);
    assert.equal(most, 4);
  });
});

describe("listingFiles", () => {
  it("numérote chaque photo selon sa place dans l'annonce, même après une photo manquante", async () => {
    const photo = { type: "image/png", data: Buffer.from("contenu").toString("base64") };
    const { files, lost } = listingFiles("Lot", [photo, null, photo]);
    assert.deepEqual(files.map(({ name, type }) => [name, type]), [["Lot (1)", "image/png"], ["Lot (3)", "image/png"]]);
    assert.equal(await files[0].text(), "contenu");
    assert.equal(lost, 1);
  });
});
