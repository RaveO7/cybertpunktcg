import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { BLURRY_CARD_NET_URL, decodeBlurryCardNet, findLookalikes, NET_HEIGHT, NET_WIDTH } from "@/lib/card-recognition/blurry-card-net";
import { bestLookalikes, identifyCard, mergeSuggestions } from "@/lib/card-recognition/suggest-cards";
import catalog from "../fixtures/catalog.json";

const net = decodeBlurryCardNet(new Uint8Array(readFileSync(path.join(process.cwd(), "public", BLURRY_CARD_NET_URL))).buffer);

function imageOf(name: string) {
  const image = catalog.printings.find(
    ({ cardId, language }) => language === "fr" && catalog.cards.find(({ id }) => id === cardId)?.name === name,
  )?.imagePath;
  if (!image) throw new Error(`${name} absente du catalogue de test.`);
  return path.basename(image);
}

/** Carte de 30 pixels de large sur la photo, tournée de `quarters` quarts de tour, dans les quatre sens essayés par la page. */
async function photographed(image: string, quarters = 0): Promise<Uint8ClampedArray[]> {
  const small = await sharp(path.join(process.cwd(), "public", "card-images", image)).flatten().resize({ width: 30 }).blur(0.6).png().toBuffer();
  const turned = await sharp(small).rotate(quarters * 90).png().toBuffer();
  return Promise.all(
    [0, 1, 2, 3].map(async (turn) => {
      const upright = await sharp(turned).rotate(turn * 90).png().toBuffer();
      const pixels = await sharp(upright).resize(NET_WIDTH, NET_HEIGHT, { fit: "contain", background: "#111" }).ensureAlpha().raw().toBuffer();
      return new Uint8ClampedArray(pixels);
    }),
  );
}

describe("réseau des cartes floues", () => {
  it.each(["Mox Inciters", "Reboot Optics", "Floor It"])("reconnaît %s à 30 pixels de large", async (name) => {
    const image = imageOf(name);
    const [upright] = await photographed(image);
    expect(findLookalikes(net, upright)[0].images).toContain(image);
  });

  it.each([1, 2, 3])("reconnaît une carte tournée de %i quart(s) de tour", async (quarters) => {
    const image = imageOf("Mox Inciters");
    expect(bestLookalikes(net, await photographed(image, quarters))[0].images).toContain(image);
  });
});

describe("identifyCard", () => {
  it("nomme une carte dont le réseau est sûr, toutes éditions à égalité", async () => {
    const image = imageOf("Mox Inciters");
    const [upright] = await photographed(image);
    const matches = identifyCard(net, upright, []);
    expect(matches?.map((match) => match.image)).toContain(image);
    expect(new Set(matches?.map(({ similarity }) => similarity))).toEqual(new Set([1]));
  });

  it("ne nomme pas une surface unie", () => {
    expect(identifyCard(net, new Uint8ClampedArray(4 * NET_WIDTH * NET_HEIGHT).fill(90), [])).toBeNull();
  });
});

describe("mergeSuggestions", () => {
  const look = (similarity: number, ...images: string[]) => ({ similarity, images });

  it("détails sûrs : devant le réseau", () => {
    expect(mergeSuggestions([{ image: "a", score: 0.5 }], [look(0.9, "b")])).toEqual(["a", "b"]);
  });

  it("détails rares : derrière le réseau, mais ils y désignent l'édition", () => {
    expect(mergeSuggestions([{ image: "b2", score: 0.005 }, { image: "a", score: 0.004 }], [look(0.9, "b1", "b2")])).toEqual(["b2", "b1", "a"]);
  });

  it("réseau qui devine : ignoré", () => {
    expect(mergeSuggestions([], [look(0.1, "b")])).toEqual([]);
  });
});
