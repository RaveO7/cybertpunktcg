// Reconnaît les cartes des annonces de data/annonces/ en deux tours : photos seules, puis avec le titre et la description.
// Usage, depuis la racine du projet : npx tsx scripts/annonces/index.ts [--refaire]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { bestLookalikes, identifyCard, mergeSuggestions } from "@/lib/card-recognition/suggest-cards";
import { type BlurryCardNet, decodeBlurryCardNet, NET_HEIGHT, NET_WIDTH } from "@/lib/card-recognition/blurry-card-net";
import { photoRows } from "@/lib/card-recognition/crop";
import { decodeFingerprints } from "@/lib/card-recognition/fingerprints";
import { fitHomography, project, type Quad, quadBounds, quartersToUpright, visibleShare } from "@/lib/card-recognition/geometry";
import { inReadingOrder } from "@/lib/card-recognition/reading-order";
import { decodeEditionNet, readEdition, weighMatches } from "@/lib/card-recognition/read-edition";
import { type DetectedCard, recognizeCards } from "@/lib/card-recognition/recognize";
import { selectPrintings } from "@/lib/card-recognition/select-printings";
import type { PrintingDTO } from "@/lib/types";
import { type AnalysedCard, ANALYSIS, type Analysis, editionOf, familyOf, fileOf, imageOf, isAnalysed, LISTINGS, listingIds, loadPrintings, photosOf, readListing } from "./catalog";
import { type ListingFacts, readListingText } from "./listing-text";

/** Mêmes limites que la page Évaluation (src/lib/client/recognize-photos.ts). */
const TARGET_PIXELS = 5_000_000;
const MAX_ENLARGEMENT = 2.4;
/** Poids d'une information de l'annonce, comme l'édition annoncée dans select-printings.ts. */
const TOLD = Math.log(30);
/** En dessous, tampon et numéro sont illisibles : seul le texte départage (ILLEGIBLE de select-printings.ts). */
const ILLEGIBLE = Math.log(0.03);
/** Largeur de la carte redressée montrée à la correction, puis donnée à l'entraînement. */
const UPRIGHT_WIDTH = 733;
const UPRIGHT_HEIGHT = 1023;

type Photo = { width: number; height: number; pixels: Buffer };
type Seen = DetectedCard & { id: string; photo: string; visible: number };
type Missed = { id: string; photo: string; quad: Quad; images: string[] };

const publicFile = (name: string) => new Uint8Array(readFileSync(path.join("public", name))).buffer;

function loadKnown() {
  return {
    index: decodeFingerprints(publicFile("card-fingerprints.bin")),
    net: decodeBlurryCardNet(publicFile("card-net.bin")),
    editionNets: ["stamp", "number", "language"].map((zone) => decodeEditionNet(publicFile(`card-net-${zone}.bin`))),
  };
}

async function openPhoto(file: string): Promise<Photo> {
  const { data, info } = await sharp(file).rotate().toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, pixels: data };
}
const toSharp = ({ width, height, pixels }: Photo) => sharp(pixels, { raw: { width, height, channels: 4 } });

/** Carte entière à la taille du petit réseau, tournée de `quarters` quarts de tour. */
async function drawForNet(photo: Photo, quad: Quad, quarters: number): Promise<Uint8ClampedArray> {
  const bounds = quadBounds(quad);
  const left = Math.max(0, Math.round(bounds.left));
  const top = Math.max(0, Math.round(bounds.top));
  const width = Math.min(photo.width - left, Math.round(bounds.width));
  const height = Math.min(photo.height - top, Math.round(bounds.height));
  if (width < 8 || height < 8) return new Uint8ClampedArray(4 * NET_WIDTH * NET_HEIGHT);
  const upright = await toSharp(photo).extract({ left, top, width, height }).rotate(90 * quarters).png().toBuffer();
  const pixels = await sharp(upright).resize(NET_WIDTH, NET_HEIGHT, { fit: "contain", background: "#0000" }).ensureAlpha().raw().toBuffer();
  return new Uint8ClampedArray(pixels);
}

/** Carte redressée, telle qu'une image du catalogue. */
async function saveUpright(photo: Photo, quad: Quad, file: string) {
  const corners = [[0, 0], [UPRIGHT_WIDTH, 0], [UPRIGHT_WIDTH, UPRIGHT_HEIGHT], [0, UPRIGHT_HEIGHT]];
  const toPhoto = fitHomography(corners.map(([x, y], i) => ({ from: { x, y }, to: quad[i] })));
  if (!toPhoto) throw new Error(`Coins alignés : ${file}`);
  const out = Buffer.alloc(3 * UPRIGHT_WIDTH * UPRIGHT_HEIGHT);
  for (let y = 0; y < UPRIGHT_HEIGHT; y++) {
    for (let x = 0; x < UPRIGHT_WIDTH; x++) {
      const at = project(toPhoto, x + 0.5, y + 0.5);
      const [left, top] = [Math.floor(at.x - 0.5), Math.floor(at.y - 0.5)];
      if (left < 0 || top < 0 || left + 1 >= photo.width || top + 1 >= photo.height) continue;
      const [fx, fy] = [at.x - 0.5 - left, at.y - 0.5 - top];
      const start = 4 * (top * photo.width + left);
      const below = start + 4 * photo.width;
      for (let c = 0; c < 3; c++) {
        const p = photo.pixels;
        out[3 * (y * UPRIGHT_WIDTH + x) + c] =
          (1 - fy) * ((1 - fx) * p[start + c] + fx * p[start + 4 + c]) + fy * ((1 - fx) * p[below + c] + fx * p[below + 4 + c]);
      }
    }
  }
  await sharp(out, { raw: { width: UPRIGHT_WIDTH, height: UPRIGHT_HEIGHT, channels: 3 } }).jpeg({ quality: 92 }).toFile(file);
}

async function recognizePhoto(known: ReturnType<typeof loadKnown>, listing: string, name: string) {
  const { index, net, editionNets } = known;
  const photo = await openPhoto(path.join(LISTINGS, listing, name));
  const rows = photoRows(new Uint8ClampedArray(photo.pixels), photo.width, photo.height);
  const ratio = Math.min(MAX_ENLARGEMENT, Math.sqrt(TARGET_PIXELS / (photo.width * rows.height)));
  const [width, height] = [Math.round(photo.width * ratio), Math.round(rows.height * ratio)];
  const resized = await toSharp(photo).extract({ left: 0, top: rows.top, width: photo.width, height: rows.height }).removeAlpha().resize(width, height, { fit: "fill", kernel: "cubic" }).raw().toBuffer();
  const gray = { width, height, data: new Float32Array(width * height) };
  for (let i = 0; i < gray.data.length; i++) gray.data[i] = (0.299 * resized[3 * i] + 0.587 * resized[3 * i + 1] + 0.114 * resized[3 * i + 2]) / 255;

  const inPhoto = (quad: Quad) => quad.map(({ x, y }) => ({ x: x / ratio, y: y / ratio + rows.top })) as Quad;
  const { cards, missed } = recognizeCards(gray, index, net.artworks);
  const found: DetectedCard[] = cards.map(({ quad, matches }) => ({ quad: inPhoto(quad), matches: weighMatches(matches, readEdition(gray, quad, editionNets), editionNets) }));
  const unknown: Missed[] = [];
  for (const { quad, guesses } of missed) {
    const place = inPhoto(quad);
    const matches = identifyCard(net, await drawForNet(photo, place, quartersToUpright(place)), guesses);
    const placed = guesses.find(({ image }) => matches?.some((match) => match.image === image));
    if (matches) {
      found.push({ quad: place, matches: weighMatches(matches, placed ? readEdition(gray, placed.quad, editionNets) : null, editionNets) });
      continue;
    }
    unknown.push({ id: `${name}:raté:${unknown.length}`, photo: name, quad: place, images: await suggestions(net, photo, place, guesses) });
  }
  const frame = { left: 0, width: photo.width, ...rows };
  const seen: Seen[] = inReadingOrder(found).map((card, i) => ({ ...card, id: `${name}:${i}`, photo: name, visible: visibleShare(card.quad, frame) }));
  return { photo, seen, unknown };
}

async function suggestions(net: BlurryCardNet, photo: Photo, quad: Quad, guesses: Parameters<typeof mergeSuggestions>[0]) {
  const turns: Uint8ClampedArray[] = [];
  for (const quarters of [0, 1, 2, 3]) turns.push(await drawForNet(photo, quad, quarters));
  return mergeSuggestions(guesses, bestLookalikes(net, turns));
}

/** Ce que l'annonce dit, ajouté à ce que la photo montre ; l'édition est pesée par selectPrintings. */
function weighText(cards: Seen[], { language, events }: ListingFacts, byImage: Map<string, PrintingDTO>): Seen[] {
  if (!language && events.length === 0) return cards;
  return cards.map((card) => {
    const legible = card.matches.some(({ evidence = 0 }) => evidence >= ILLEGIBLE);
    return {
      ...card,
      matches: card.matches.map((match) => {
        const printing = byImage.get(match.image);
        const told = [printing?.language === language, events.some((code) => printing?.setCode.startsWith(code))].filter(Boolean).length;
        return { ...match, evidence: (legible ? (match.evidence ?? 0) : 0) + told * TOLD };
      }),
    };
  });
}

/** Le tampon ou le numéro se lit sur la photo ; sinon l'édition vient du lot ou du texte. */
const isLegible = ({ matches }: DetectedCard) => matches.some(({ evidence }) => evidence !== undefined && evidence >= ILLEGIBLE);

function judge(seen: Seen[], facts: ListingFacts, printings: PrintingDTO[]): AnalysedCard[] {
  const byImage = new Map(printings.map((printing) => [imageOf(printing), printing]));
  const alone = new Map(selectPrintings(seen, printings, null).map((result) => [result.card.id, result]));
  const legible = new Set(seen.filter(isLegible).map(({ id }) => id));
  const announced = facts.edition && { edition: facts.edition, family: null };
  return selectPrintings(weighText(seen, facts, byImage), printings, announced).map(({ card, printing, lookalikes }) => {
    const [first, second] = [imageOf(alone.get(card.id)!.printing), imageOf(printing)];
    const close = printings.filter(({ id }) => lookalikes.has(id));
    const edition = editionOf(printing);
    const readable = legible.has(card.id);
    // Photo illisible : le texte complète, il ne contredit rien. Même famille : personne ne lirait mieux le numéro.
    const doubt = readable && first !== second ? "changed" : close.some((other) => familyOf(other) !== familyOf(printing)) ? "close" : facts.edition && edition && edition !== facts.edition ? "contradicts" : null;
    const possible = [...new Set([second, ...(doubt === "changed" ? [first] : []), ...close.map(imageOf)])];
    const similarity = new Map(card.matches.map((match) => [match.image, match.similarity]));
    const versions = printings.filter(({ cardId, imagePath }) => cardId === printing.cardId && imagePath).map(imageOf);
    versions.sort((a, b) => (similarity.get(b) ?? 0) - (similarity.get(a) ?? 0));
    // Une seule édition dans cette langue (le français n'existe qu'en Retail) : elle est sûre même sans la lire.
    const editions = new Set(printings.filter(({ cardId, language }) => cardId === printing.cardId && language === printing.language).map(editionOf).filter(Boolean));
    const unreadable = !readable && editions.size > 1 ? "edition" : possible.length > 1 ? "number" : null;
    return { id: card.id, photo: card.photo, quad: card.quad, first, second, possible, unreadable, choices: [...new Set([...possible, ...versions])], doubt };
  });
}

async function analyse(known: ReturnType<typeof loadKnown>, printings: PrintingDTO[], listing: string) {
  const seen: Seen[] = [];
  const unknown: Missed[] = [];
  const photos = new Map<string, Photo>();
  for (const name of photosOf(listing)) {
    const result = await recognizePhoto(known, listing, name);
    photos.set(name, result.photo);
    seen.push(...result.seen);
    unknown.push(...result.unknown);
  }
  // Le texte n'est ouvert qu'ici, une fois toutes les photos lues.
  const { titre, description } = readListing(listing);
  const facts = readListingText(titre, description);
  const cards: AnalysedCard[] = [
    ...judge(seen, facts, printings),
    ...unknown.map(({ id, photo, quad, images }) => ({ id, photo, quad, first: null, second: null, possible: [], unreadable: null, choices: images, doubt: "missed" as const })),
  ];
  const folder = path.join(LISTINGS, listing, "cartes");
  mkdirSync(folder, { recursive: true });
  for (const { id, photo, quad } of cards) await saveUpright(photos.get(photo)!, quad, path.join(folder, `${fileOf(id)}.jpg`));
  const told = [facts.edition, facts.language, ...facts.events].filter(Boolean).join(", ");
  const analysis: Analysis = { facts: told, cards };
  writeFileSync(path.join(LISTINGS, listing, ANALYSIS), JSON.stringify(analysis));
  const count = (test: (card: AnalysedCard) => boolean) => cards.filter(test).length;
  console.log(`${listing} [${told || "texte muet"}] : ${cards.length} cartes, ${count(({ doubt }) => doubt === null)} sûres, ${count(({ doubt }) => doubt === "missed")} non reconnues, ${count(({ doubt }) => doubt === "changed")} changées au 2e tour, ${count(({ doubt }) => doubt === "close" || doubt === "contradicts")} hésitations`);
}

export async function analyseNew(redo = false) {
  const todo = listingIds().filter((id) => redo || !isAnalysed(id));
  if (todo.length === 0) return;
  const known = loadKnown();
  const printings = loadPrintings();
  for (const id of todo) await analyse(known, printings, id);
}
