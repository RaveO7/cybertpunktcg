import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { BLURRY_CARD_NET_URL, decodeBlurryCardNet } from "@/lib/card-recognition/blurry-card-net";
import { photoRows } from "@/lib/card-recognition/crop";
import { decodeFingerprints, encodeFingerprints, FINGERPRINTS_URL } from "@/lib/card-recognition/fingerprints";
import { fitHomography, isPlausibleCard, project, type Quad, quadAround, quadBounds } from "@/lib/card-recognition/geometry";
import { type DetectedCard, recognizeCards, suggestImages } from "@/lib/card-recognition/recognize";
import { type Edition, selectPrintings } from "@/lib/card-recognition/select-printings";
import { CARD_BACK_IMAGE } from "@/lib/card-image";
import type { PrintingDTO } from "@/lib/types";
import catalog from "../fixtures/catalog.json";
import { cardPhoto } from "../helpers/card-photo";

const file = readFileSync(path.join(process.cwd(), "public", FINGERPRINTS_URL));
const index = decodeFingerprints(new Uint8Array(file).buffer);
const { artworks } = decodeBlurryCardNet(new Uint8Array(readFileSync(path.join(process.cwd(), "public", BLURRY_CARD_NET_URL))).buffer);

async function toGray(photo: Buffer) {
  const { data, info } = await sharp(photo).grayscale().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: Float32Array.from(data, (value) => value / 255) };
}

const recognize = async (photo: Buffer) => recognizeCards(await toGray(photo), index, artworks).cards;

describe("index des empreintes", () => {
  it("couvre toutes les images de cartes (sinon : npm run fingerprints)", () => {
    const images = readdirSync(path.join(process.cwd(), "public", "card-images")).filter(
      (name) => /\.(webp|png|jpe?g|avif)$/i.test(name) && name !== path.basename(CARD_BACK_IMAGE),
    );
    expect(index.images.map(({ name }) => name).sort()).toEqual(images.sort());
  });

  it("se relit à l'identique", () => {
    expect(Buffer.from(encodeFingerprints(index)).equals(file)).toBe(true);
  });
});

describe("recognizeCards", () => {
  const rogue = "d97bfbb9-99ca-48bb-922a-367c79d2d689.webp";
  const relic = "115488f8-bdb9-44ed-949d-07fc67b3915f.webp";

  it("trouve chaque carte, tournée ou en double, dans la bonne langue et l'ordre de lecture", async () => {
    const cards = await recognize(
      await cardPhoto(1200, 520, [
        { file: rogue, left: 40, top: 40, width: 280 },
        { file: relic, left: 400, top: 30, width: 280, angle: 12 },
        { file: rogue, left: 860, top: 60, width: 260, angle: -5 },
      ]),
    );
    const found = cards.map(({ matches, quad }) => ({ image: matches[0].image, x: quad[0].x }));
    expect(found.map(({ image }) => image)).toEqual([rogue, relic, rogue]);
    expect(found[0].x).toBeCloseTo(40, -1);
  });

  it("ne voit pas une seconde carte dans les détails de la première", async () => {
    const delamainCab = "e15c07b6-f563-4825-aad4-6b3068c1ab85.webp";
    for (const width of [560, 700]) {
      const cards = await recognize(await cardPhoto(1000, 1200, [{ file: delamainCab, left: 140, top: 100, width }]));
      expect(cards).toHaveLength(1);
    }
  });

  it("trouve les cartes d'une pile en éventail, même deux exemplaires qui se suivent", async () => {
    const pile = [rogue, relic, relic, rogue];
    const cards = await recognize(await cardPhoto(1000, 640, pile.map((file, i) => ({ file, left: 60 + 150 * i, top: 60, width: 360 }))));
    expect(cards.map(({ matches }) => matches[0].image)).toEqual(pile);
    cards.forEach(({ quad }, i) => expect(Math.abs(quad[0].x - (60 + 150 * i))).toBeLessThan(10));
  });

  it("ne confond pas deux dessins qui partagent leur texte de règle", async () => {
    // Dessin brouillé, texte lisible : le texte, commun aux deux dessins de The Relic, ne prouve rien.
    const otherRelic = "38d14168-c182-4a34-a3b2-1b8380ab6635.webp";
    const [width, height] = [120, 168];
    const card = await sharp(path.join(process.cwd(), "public", "card-images", otherRelic)).resize({ width, height, fit: "fill" }).blur(1.2).png().toBuffer();
    const art = await sharp(card).extract({ left: 0, top: 0, width, height: 92 }).blur(9).toBuffer();
    const small = await sharp({ create: { width: 240, height: 280, channels: 3, background: "#2b2622" } })
      .composite([card, art].map((input) => ({ input, left: 45, top: 40 })))
      .png()
      .toBuffer();
    const cards = await recognize(await sharp(small).resize({ width: 576, kernel: "linear" }).toBuffer());
    expect(cards.map(({ matches }) => artworks.find((images) => images.includes(matches[0].image)))).toEqual([
      artworks.find((images) => images.includes(otherRelic)),
    ]);
  });

  it("ne voit aucune carte dans un décor", async () => {
    const noise = await sharp({ create: { width: 900, height: 600, channels: 3, background: "#777", noise: { type: "gaussian", mean: 128, sigma: 60 } } })
      .blur(1.5)
      .jpeg()
      .toBuffer();
    expect(await recognize(noise)).toEqual([]);
  });
});

describe("suggestImages", () => {
  const mox = "Mox Inciters";

  it("propose la carte floue que la photo entière a ratée", async () => {
    const image = catalog.printings.find(
      ({ cardId, language }) => language === "fr" && catalog.cards.find(({ id }) => id === cardId)?.name === mox,
    )?.imagePath;
    if (!image) throw new Error(`${mox} absente du catalogue de test.`);
    const file = path.basename(image);
    // Carte de 100 pixels de large, comme sur une annonce, agrandie ensuite.
    const small = await sharp(await cardPhoto(160, 220, [{ file, left: 30, top: 40, width: 100 }])).blur(1).toBuffer();
    const enlarged = await sharp(small).resize({ width: 700, kernel: "cubic" }).toBuffer();
    expect(await recognize(small)).toEqual([]);
    // Trop floue pour distinguer les langues : la bonne carte suffit.
    const [{ image: best }] = suggestImages(await toGray(enlarged), index);
    const found = catalog.printings.find(({ imagePath }) => imagePath?.endsWith(best));
    expect(catalog.cards.find(({ id }) => id === found?.cardId)?.name).toBe(mox);
  });

  it("ne propose rien pour un endroit vide", async () => {
    expect(suggestImages(await toGray(await cardPhoto(700, 980, [])), index)).toEqual([]);
  });
});

describe("géométrie", () => {
  it("retrouve une homographie d'après des paires exactes", () => {
    const expected = [200, 30, 50, -20, 210, 80, 0.1, 0.05, 1];
    const from = [[0, 0], [1, 0], [1, 1.4], [0, 1.4], [0.4, 0.6]].map(([x, y]) => ({ x, y }));
    const fitted = fitHomography(from.map((point) => ({ from: point, to: project(expected, point.x, point.y) })));
    fitted?.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 3));
    expect(fitted).not.toBeNull();
  });

  it("encadre une carte montrée du doigt, centrée et aux proportions d'une carte", () => {
    const quad = quadAround({ x: 100, y: 200 }, 50);
    expect(quadBounds(quad)).toEqual({ left: 75, top: 165, width: 50, height: 70 });
    expect(isPlausibleCard(quad, 1.4)).toBe(true);
  });

  it("refuse une carte en miroir ou écrasée", () => {
    const quad = (w: number, h: number): Quad => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
    expect(isPlausibleCard(quad(100, 140), 1.4)).toBe(true);
    expect(isPlausibleCard(quad(-100, 140), 1.4)).toBe(false);
    expect(isPlausibleCard(quad(100, 30), 1.4)).toBe(false);
  });
});

describe("photoRows", () => {
  /** Image dont seules les lignes données ont du détail. */
  const pixels = (height: number, textured: (y: number) => boolean) => {
    const data = new Uint8ClampedArray(10 * height * 4).fill(255);
    for (let y = 0; y < height; y++) if (textured(y)) data[(y * 10 + 3) * 4 + 1] = 0;
    return data;
  };

  it("isole la photo d'une capture d'écran", () => {
    expect(photoRows(pixels(200, (y) => y < 6 || (y >= 60 && y < 140)), 10, 200)).toEqual({ top: 60, height: 80 });
  });

  it("garde une photo entière malgré une fine bande unie, et une image tout unie", () => {
    expect(photoRows(pixels(200, (y) => y !== 100), 10, 200)).toEqual({ top: 0, height: 200 });
    expect(photoRows(pixels(200, () => false), 10, 200)).toEqual({ top: 0, height: 200 });
  });
});

describe("selectPrintings", () => {
  const printing = (id: string, cardId: string, setCode: string, language: string, marketPrice: string | null) =>
    ({ id, cardId, setCode, language, marketPrice, imagePath: `/card-images/${id}.webp` }) as PrintingDTO;
  const catalog = [
    printing("a-beta", "a", "welcometonightcitybeta", "en", "2"),
    printing("a-en", "a", "welcometonightcityretail", "en", "1"),
    printing("a-fr", "a", "welcometonightcityretail-fr", "fr", "1"),
    printing("b-fr", "b", "welcometonightcityretail-fr", "fr", "5"),
    printing("b-en", "b", "welcometonightcityretail", "en", "5"),
  ];
  const detected = (...matches: [string, number][]): DetectedCard => ({
    quad: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }],
    matches: matches.map(([image, similarity]) => ({ image: `${image}.webp`, similarity })),
  });
  const ids = (cards: DetectedCard[]) => selectPrintings(cards, catalog, null).map((entry) => entry.printing.id);

  it("départage des tirages semblables par la langue du lot, puis par l'extension principale", () => {
    expect(ids([detected(["b-fr", 1]), detected(["b-fr", 1]), detected(["a-beta", 1], ["a-en", 0.95], ["a-fr", 0.9])])).toEqual(["b-fr", "b-fr", "a-fr"]);
    expect(ids([detected(["a-beta", 1], ["a-en", 0.95])])).toEqual(["a-en"]);
  });

  it("ne déduit pas la langue du lot d'une carte dont seul le dessin est reconnu", () => {
    const byLook = detected(["a-en", 1], ["a-beta", 1], ["a-fr", 1]);
    expect(ids([detected(["b-fr", 1]), byLook, byLook])).toEqual(["b-fr", "a-fr", "a-fr"]);
  });

  it("garde un tirage nettement plus ressemblant, même d'une autre langue", () => {
    expect(ids([detected(["b-fr", 1]), detected(["b-fr", 1]), detected(["a-beta", 1], ["a-fr", 0.5])])).toEqual(["b-fr", "b-fr", "a-beta"]);
  });

  it("suit le tampon et le numéro lus sur la photo, plutôt que l'extension la plus courante", () => {
    const read = detected(["a-en", 1], ["a-beta", 0.95]);
    const [unsure, sure] = [Math.log(0.4), Math.log(0.001)].map((evidence) => ({
      ...read,
      matches: [{ ...read.matches[0], evidence }, { ...read.matches[1], evidence: Math.log(0.6) }],
    }));
    const [doubt, clear] = selectPrintings([unsure, sure], catalog, null);
    expect([doubt.printing.id, doubt.uncertain]).toEqual(["a-en", true]);
    expect([clear.printing.id, clear.uncertain]).toEqual(["a-beta", false]);
  });

  describe("extension déduite du reste du lot", () => {
    const names = ["a", "b", "c", "d"];
    const sets = [["main", "welcometonightcityretail"], ["starter", "theheistretailstarterdeck"], ["beta", "welcometonightcitybeta"]];
    const printings = names.flatMap((card) => sets.map(([set, code]) => printing(`${card}-${set}`, card, code, "en", "1")));
    const chosen = (cards: DetectedCard[], edition: Edition | null = null) =>
      selectPrintings(cards, printings, edition && { edition, family: null }).map((entry) => entry.printing.id);
    const doubtful = (card: string) => detected([`${card}-main`, 1], [`${card}-starter`, 1], [`${card}-beta`, 1]);

    it("une carte illisible suit l'extension des cartes bien lues", () => {
      expect(chosen([detected(["a-starter", 1]), detected(["b-starter", 1]), doubtful("c")])).toEqual(["a-starter", "b-starter", "c-starter"]);
      expect(chosen([detected(["a-beta", 1]), detected(["b-beta", 1]), doubtful("c")])).toEqual(["a-beta", "b-beta", "c-beta"]);
    });

    it("sans autre indice, l'extension principale ; une carte en double ne se confirme pas elle-même", () => {
      expect(chosen([doubtful("a"), doubtful("b")])).toEqual(["a-main", "b-main"]);
      const leaning = detected(["a-beta", 1], ["a-main", 0.95]);
      expect(chosen([leaning, leaning, leaning])).toEqual(["a-main", "a-main", "a-main"]);
    });

    it("l'édition du titre de l'annonce tranche quand la photo ne dit rien, sans écarter une carte bien lue", () => {
      const montage = names.slice(0, 3).map((card) => detected([`${card}-main`, 1], [`${card}-beta`, 0.92]));
      expect(chosen(montage)).toEqual(["a-main", "b-main", "c-main"]);
      expect(chosen(montage, "beta")).toEqual(["a-beta", "b-beta", "c-beta"]);
      const legible = detected(["d-main", 1], ["d-beta", 0.6]);
      expect(chosen([...montage, legible], "beta")).toEqual(["a-beta", "b-beta", "c-beta", "d-main"]);
    });

    it("une édition annoncée ne désigne pas une promo d'avant-première", () => {
      const promo = printing("d-promo", "d", "prereleasebeta", "en", "8");
      const hesitant = detected(["d-promo", 1], ["d-beta", 0.8]);
      const others = ["a", "b", "c"].map((card) => detected([`${card}-beta`, 1]));
      const last = selectPrintings([...others, hesitant], [...printings, promo], { edition: "beta", family: null }).at(-1);
      expect([last?.printing.id, last?.uncertain]).toEqual(["d-beta", true]);
      const legible = detected(["d-promo", 1], ["d-beta", 0.5]);
      expect(selectPrintings([...others, legible], [...printings, promo], { edition: "beta", family: null }).at(-1)?.printing.id).toBe("d-promo");
    });

    it("le titre qui nomme une famille (box topper) et son édition désigne le bon tirage spécial", () => {
      // Carte qui n'existe qu'en box topper : la photo ne lit ni tampon ni numéro (scellé).
      const toppers = [
        printing("e-topbeta", "e", "boxtoppersbeta", "en", "17"),
        printing("e-topretail", "e", "boxtoppersretail", "en", "8"),
        printing("e-topfr", "e", "boxtoppersretail-fr", "fr", "8"),
      ];
      const look = detected(["e-topbeta", 1], ["e-topretail", 1], ["e-topfr", 1]);
      const pick = (announced: Parameters<typeof selectPrintings>[2]) => selectPrintings([look], toppers, announced)[0].printing.id;
      // Sans la famille, « beta » seul ne tire pas vers un box topper : l'extension la plus courante (retail) l'emporte.
      expect(pick({ edition: "beta", family: null })).toBe("e-topretail");
      // « box topper beta » : le box topper beta, pas le retail.
      expect(pick({ edition: "beta", family: "boxtoppers" })).toBe("e-topbeta");
      expect(pick({ edition: "retail", family: "boxtoppers" })).toBe("e-topretail");
    });

    it("une lecture qui ne correspond à aucun tirage ne compte pas : le reste du lot décide", () => {
      const others = ["a", "b", "c"].map((card) => detected([`${card}-beta`, 1]));
      const card = detected(["d-main", 1], ["d-beta", 1]);
      const read = (main: number, beta: number) => ({ ...card, matches: [{ ...card.matches[0], evidence: main }, { ...card.matches[1], evidence: beta }] });
      expect(chosen([...others, read(-4.2, -10.2)]).at(-1)).toBe("d-beta");
      expect(chosen([...others, read(-0.2, -6.2)]).at(-1)).toBe("d-main");
    });

    it("une carte bien lue garde son extension au milieu d'un autre lot", () => {
      const others = ["a", "b", "c"].map((card) => detected([`${card}-beta`, 1]));
      expect(chosen([...others, detected(["d-main", 1], ["d-beta", 0.6])])).toEqual(["a-beta", "b-beta", "c-beta", "d-main"]);
    });
  });

  it("signale un doute seulement quand le prix en dépend, et ignore une image hors catalogue", () => {
    const [doubt, sure] = selectPrintings([detected(["a-en", 1], ["a-beta", 0.95]), detected(["b-en", 1], ["b-fr", 0.95]), detected(["zz", 1])], catalog, null);
    expect([doubt.uncertain, sure.uncertain]).toEqual([true, false]);
    expect(ids([detected(["zz", 1])])).toEqual([]);
  });
});
