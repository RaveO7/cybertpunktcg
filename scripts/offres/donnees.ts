// Fichiers partagés par les étapes de scripts/offres (voir README.md). Tout reste dans data/, hors git.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { CardMatch } from "@/lib/card-recognition/recognize";

const DATA = path.join(process.env.OFFRES_RACINE ?? process.cwd(), "data");
export const RECOGNIZED_DIR = path.join(DATA, "offres");
export const EVALUATIONS = path.join(RECOGNIZED_DIR, "evaluations.json");

const listingSchema = z.object({
  cle: z.string(),
  source: z.enum(["vinted", "leboncoin"]),
  titre: z.string(),
  description: z.string(),
  prix: z.number(),
  total: z.number().nullable(),
  type: z.string(),
});
export type Listing = z.infer<typeof listingSchema>;

export const readListings = () => z.object({ annonces: z.array(listingSchema) }).parse(JSON.parse(readFileSync(path.join(RECOGNIZED_DIR, "retenues.json"), "utf8")));
export const photoFile = (key: string) => path.join(RECOGNIZED_DIR, "photos", `${key}.jpg`);

/** Cartes vues sur la première photo, toutes parts réunies. */
export function readRecognized(): Map<string, CardMatch[][]> {
  const files = readdirSync(RECOGNIZED_DIR).filter((name) => /^reconnues-\d+-\d+\.json$/.test(name));
  // Fichiers écrits par reconnaitre.ts.
  return new Map(files.flatMap((name) => Object.entries(JSON.parse(readFileSync(path.join(RECOGNIZED_DIR, name), "utf8")) as Record<string, CardMatch[][]>)));
}

const analysisSchema = z.object({ cards: z.array(z.object({ photo: z.string(), second: z.string().nullable() })) });

/** Images des cartes d'une annonce Leboncoin dont toutes les photos ont été analysées (scripts/annonces) ; null : jamais analysée. */
export function readFullAnalysis(key: string): string[] | null {
  const file = path.join(DATA, "annonces", key.slice(1), "analyse.json");
  if (!key.startsWith("l") || !existsSync(file)) return null;
  const { cards } = analysisSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  // Une carte revue sur une autre photo n'est pas un deuxième exemplaire : on garde la photo qui en montre le plus.
  const most = new Map<string, number>();
  for (const photo of new Set(cards.map((card) => card.photo))) {
    const seen = new Map<string, number>();
    for (const card of cards) if (card.photo === photo && card.second) seen.set(card.second, (seen.get(card.second) ?? 0) + 1);
    for (const [image, count] of seen) most.set(image, Math.max(count, most.get(image) ?? 0));
  }
  return [...most].flatMap(([image, count]) => Array<string>(count).fill(image));
}
