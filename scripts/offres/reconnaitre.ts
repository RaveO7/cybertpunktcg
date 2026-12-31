// Reconnaît les cartes de la première photo des annonces dont le titre ne suffit pas (hors scellé) : data/offres/reconnues.json.
//
//   DATABASE_URL="file:./data/collection.db" npx tsx scripts/offres/reconnaitre.ts [--part 0/3]
//
// Reprenable : une photo déjà lue n'est pas refaite. `--part i/n` partage le travail entre plusieurs processus.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { BLURRY_CARD_NET_URL, decodeBlurryCardNet } from "@/lib/card-recognition/blurry-card-net";
import { decodeFingerprints, FINGERPRINTS_URL } from "@/lib/card-recognition/fingerprints";
import { type CardMatch, recognizeCards } from "@/lib/card-recognition/recognize";
import { loadProducts } from "./catalogue";
import { type Listing, photoFile, readListings, readRecognized, RECOGNIZED_DIR } from "./donnees";
import { matchCard } from "./texte";

/** Mêmes limites que la page Évaluation (src/lib/client/recognize-photos.ts), sur moins de pixels : vignettes surtout. */
const TARGET_PIXELS = 2_000_000;
const MAX_ENLARGEMENT = 2.4;
const LOG_EVERY = 25;

async function grayPhoto(file: string) {
  const { width = 1, height = 1 } = await sharp(file).metadata();
  const ratio = Math.min(MAX_ENLARGEMENT, Math.sqrt(TARGET_PIXELS / (width * height)));
  const { data, info } = await sharp(file)
    .resize(Math.round(width * ratio), Math.round(height * ratio), { fit: "fill", kernel: "cubic" })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: Float32Array.from(data, (value) => value / 255) };
}

const publicFile = (name: string) => new Uint8Array(readFileSync(path.join("public", name))).buffer;

async function main() {
  const at = process.argv.indexOf("--part");
  const [part, parts] = at > 0 ? process.argv[at + 1].split("/").map(Number) : [0, 1];
  const output = path.join(RECOGNIZED_DIR, `reconnues-${part}-${parts}.json`);
  const done = (existsSync(output) ? JSON.parse(readFileSync(output, "utf8")) : {}) as Record<string, CardMatch[][]>;
  const index = decodeFingerprints(publicFile(FINGERPRINTS_URL));
  const { artworks } = decodeBlurryCardNet(publicFile(BLURRY_CARD_NET_URL));
  const known = readRecognized();
  const save = () => writeFileSync(output, JSON.stringify(done));

  const products = await loadProducts();
  const needsPhoto = ({ type, titre }: Listing) => type === "lot" || (type === "carte" && !matchCard(titre, products).sure);
  const todo = readListings().annonces.filter((listing) => needsPhoto(listing) && !known.has(listing.cle) && existsSync(photoFile(listing.cle))).filter((_, i) => i % parts === part);
  for (const [i, { cle }] of todo.entries()) {
    // Notée vide avant d'être lue : une photo qui bloque la reconnaissance est sautée à la relance.
    done[cle] = [];
    save();
    const { cards } = recognizeCards(await grayPhoto(photoFile(cle)), index, artworks);
    done[cle] = cards.map(({ matches }) => matches);
    if (i % LOG_EVERY === 0) console.error(`  ${i}/${todo.length}`);
  }
  save();
  console.error(`${todo.length} photos lues`);
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
