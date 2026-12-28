import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { BLURRY_CARD_NET_URL, decodeBlurryCardNet } from "@/lib/card-recognition/blurry-card-net";
import { decodeFingerprints, FINGERPRINTS_URL } from "@/lib/card-recognition/fingerprints";
import { decodeEditionNet, LANGUAGE_NET_URL, NUMBER_NET_URL, readEdition, STAMP_NET_URL, weighMatches } from "@/lib/card-recognition/read-edition";
import { recognizeCards } from "@/lib/card-recognition/recognize";
import { selectPrintings } from "@/lib/card-recognition/select-printings";
import { CARD_BACK_IMAGE } from "@/lib/card-image";
import type { PrintingDTO } from "@/lib/types";
import catalog from "../fixtures/catalog.json";
import { cardPhoto } from "../helpers/card-photo";

const open = (url: string) => new Uint8Array(readFileSync(path.join(process.cwd(), "public", url))).buffer;
const index = decodeFingerprints(open(FINGERPRINTS_URL));
const { artworks } = decodeBlurryCardNet(open(BLURRY_CARD_NET_URL));
const nets = [STAMP_NET_URL, NUMBER_NET_URL, LANGUAGE_NET_URL].map((url) => decodeEditionNet(open(url)));

const setCodes = new Map(catalog.sets.map(({ id, code }) => [id, code]));
const printings = catalog.printings
  .map((printing) => ({ ...printing, setCode: setCodes.get(printing.setId) ?? "", marketPrice: null }) as unknown as PrintingDTO)
  .filter(({ setCode }) => !setCode.startsWith("sealed"));

function printingOf(setCode: string, collectorNumber: string) {
  const found = printings.find((printing) => printing.setCode === setCode && printing.collectorNumber === collectorNumber);
  if (!found?.imagePath) throw new Error(`${setCode} ${collectorNumber} absente du catalogue de test.`);
  return { id: found.id, file: path.basename(found.imagePath) };
}

describe("readEdition", () => {
  it("connaît toutes les images de cartes (sinon : python reconnaissance/entrainer_editions.py)", () => {
    const sealed = new Set(
      catalog.printings.filter(({ setId }) => setCodes.get(setId)?.startsWith("sealed")).map(({ imagePath }) => path.basename(imagePath ?? "")),
    );
    const known = new Set(printings.map(({ imagePath }) => path.basename(imagePath ?? "")));
    const images = readdirSync(path.join(process.cwd(), "public", "card-images")).filter(
      (name) => known.has(name) && !sealed.has(name) && name !== path.basename(CARD_BACK_IMAGE),
    );
    for (const { answers } of nets) expect(images.filter((image) => !(image in answers))).toEqual([]);
  });

  // Même dessin à chaque fois : seuls le tampon ou le numéro changent.
  it.each([
    ["Mantis Blades retail", "welcometonightcityretail", "025"],
    ["Lames Mantis, retail française", "welcometonightcityretail-fr", "025"],
    ["Mantis Blades beta", "welcometonightcitybeta", "β025"],
    ["Mantis Blades beta d'avant-première, gros β", "prereleasebeta", "011"],
    ["Mantis Blades alpha", "alphakit", "A019"],
    ["Maman Brigitte Brawl", "nightcitybrawls1", "015"],
    ["Maman Brigitte Brawl Champ", "nightcitybrawls1", "033"],
    ["Maman Brigitte Judge", "nightcitybrawls1", "037"],
    ["Adam Smasher Showdown Champ", "nightcityshowdowns1", "004"],
    ["V Edgerunner", "edgerunneropens1", "013"],
    ["V Edgerunner Finalist", "edgerunneropens1", "021"],
    ["V Edgerunner Champion", "edgerunneropens1", "025"],
  ])("choisit le bon tirage : %s", async (_, setCode, number) => {
    const { id, file } = printingOf(setCode, number);
    const photo = await cardPhoto(620, 760, [{ file, left: 80, top: 60, width: 440, angle: 4 }]);
    const { data, info } = await sharp(photo).grayscale().raw().toBuffer({ resolveWithObject: true });
    const image = { width: info.width, height: info.height, data: Float32Array.from(data, (value) => value / 255) };
    const cards = recognizeCards(image, index, artworks).cards.map((card) => ({ ...card, matches: weighMatches(card.matches, readEdition(image, card.quad, nets), nets) }));
    expect(selectPrintings(cards, printings, null).map(({ printing }) => printing.id)).toEqual([id]);
  });

  it("ne dit rien quand une image possible est inconnue des réseaux", () => {
    const { file } = printingOf("welcometonightcityretail", "025");
    const matches = [{ image: file, similarity: 1 }, { image: "nouvelle.webp", similarity: 0.9 }];
    const reading = nets.map(({ questions }) => questions.map((answers) => answers.map(() => -1)));
    expect(weighMatches(matches, reading, nets)).toBe(matches);
  });
});
