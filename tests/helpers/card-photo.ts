import path from "node:path";
import sharp from "sharp";

const IMAGES = path.join(process.cwd(), "public", "card-images");

export type PlacedCard = { file: string; left: number; top: number; width: number; angle?: number; mirrored?: boolean };

/** Fausse photo : des cartes du catalogue posées sur un fond sombre, floutées et pâlies comme sous une pochette. */
export async function cardPhoto(width: number, height: number, cards: PlacedCard[]) {
  const layers = await Promise.all(
    cards.map(async ({ file, left, top, width: size, angle = 0, mirrored = false }) => ({
      input: await sharp(path.join(IMAGES, file))
        .resize({ width: size })
        .flop(mirrored)
        .blur(0.6)
        .modulate({ brightness: 0.85 })
        .png()
        .toBuffer()
        .then((image) => sharp(image).rotate(angle, { background: "#00000000" }).png().toBuffer()),
      left,
      top,
    })),
  );
  return sharp({ create: { width, height, channels: 3, background: "#2b2622" } }).composite(layers).jpeg({ quality: 80 }).toBuffer();
}
