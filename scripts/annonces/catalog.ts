// Annonces enregistrées dans data/annonces/<id>/ (leboncoin.py, ou photos déposées sur la page de correction) et catalogue.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { Edition } from "@/lib/card-recognition/select-printings";
import type { PrintingDTO } from "@/lib/types";

/** `ANNONCES` : dossier principal quand le code tourne dans un worktree. */
export const LISTINGS = process.env.ANNONCES ?? path.join("data", "annonces");
export const ANALYSIS = "analyse.json";
export const ANSWERS = "reponses.json";
export const COMMENTS = "commentaires.json";

const point = z.object({ x: z.number(), y: z.number() });
/**
 * Ce que la photo ne montre pas : « number », édition et langue sûres mais plusieurs numéros possibles ; « edition »,
 * seules la carte et la langue sont sûres.
 */
const unreadable = z.enum(["number", "edition"]);
const foundCard = z.object({
  id: z.string(),
  photo: z.string(),
  quad: z.tuple([point, point, point, point]),
  /** Image choisie sur la photo seule, puis avec le texte de l'annonce ; null : carte vue mais pas reconnue. */
  first: z.string().nullable(),
  second: z.string().nullable(),
  /** Images encore possibles après le second tour, celle choisie d'abord. */
  possible: z.array(z.string()),
  unreadable: unreadable.nullable(),
  /** Toutes les versions de la carte, ou les cartes ressemblantes si elle n'est pas reconnue, la plus probable d'abord. */
  choices: z.array(z.string()),
  /** Pourquoi la carte est à montrer ; null : sûre. */
  doubt: z.enum(["missed", "changed", "close", "contradicts"]).nullable(),
});
export const analysisSchema = z.object({ facts: z.string(), cards: z.array(foundCard) });
export type Analysis = z.infer<typeof analysisSchema>;
export type AnalysedCard = Analysis["cards"][number];

/** Bonne image, ou pourquoi il n'y en a pas : pas une carte du catalogue, illisible même à l'œil. */
export const answersSchema = z.record(z.string(), z.union([z.object({ image: z.string(), unreadable: unreadable.optional() }), z.object({ none: z.enum(["not-a-card", "illegible"]) })]));
export type Answers = z.infer<typeof answersSchema>;

/** Remarques laissées à la correction, par carte ; clé vide : l'annonce entière. */
export const commentsSchema = z.record(z.string(), z.string().max(2000));
export type Comments = z.infer<typeof commentsSchema>;

/** Adresse de l'annonce, ouverte d'un clic : `https` seulement. */
export const listingUrl = z.string().regex(/^https:\/\//);
const listingSchema = z.object({ titre: z.string(), description: z.string(), url: listingUrl.optional() });

export const listingIds = () => (existsSync(LISTINGS) ? readdirSync(LISTINGS).filter((id) => existsSync(path.join(LISTINGS, id, "annonce.json"))) : []);
export const photosOf = (id: string) => readdirSync(path.join(LISTINGS, id)).filter((name) => name.startsWith("photo-")).sort();
const readJson = (id: string, name: string): unknown => JSON.parse(readFileSync(path.join(LISTINGS, id, name), "utf8"));
export const readListing = (id: string) => listingSchema.parse(readJson(id, "annonce.json"));
export const readAnalysis = (id: string) => analysisSchema.parse(readJson(id, ANALYSIS));
export const isAnalysed = (id: string) => existsSync(path.join(LISTINGS, id, ANALYSIS));
export const readAnswers = (id: string): Answers => (existsSync(path.join(LISTINGS, id, ANSWERS)) ? answersSchema.parse(readJson(id, ANSWERS)) : {});
export const readComments = (id: string): Comments => (existsSync(path.join(LISTINGS, id, COMMENTS)) ? commentsSchema.parse(readJson(id, COMMENTS)) : {});

/** Tirages du catalogue de test, le même que celui de l'entraînement. */
export function loadPrintings(): PrintingDTO[] {
  // Fichier du dépôt, écrit par scripts/export-test-fixtures.ts : seuls les champs lus ici sont complétés.
  const catalog = JSON.parse(readFileSync(path.join("tests", "fixtures", "catalog.json"), "utf8")) as {
    sets: { id: string; code: string }[];
    printings: (PrintingDTO & { setId: string })[];
  };
  const codes = new Map(catalog.sets.map(({ id, code }) => [id, code]));
  return catalog.printings.map((printing) => ({ ...printing, setCode: codes.get(printing.setId) ?? "", marketPrice: null }));
}
export const imageOf = ({ imagePath }: PrintingDTO) => imagePath?.split("/").pop() ?? "";

export function editionOf({ setCode }: PrintingDTO): Edition | null {
  if (setCode.startsWith("alpha")) return "alpha";
  return setCode.includes("beta") ? "beta" : setCode.includes("retail") ? "retail" : null;
}

/** Famille d'un tirage : ce qu'on sait de lui sans lire son numéro. Un tampon d'avant-première se voit, comme un cadre Brawl. */
export function familyOf(printing: PrintingDTO): string {
  const event = /^(prerelease|boxtoppers|nightcity|edgerunner|judge|PRM|sealed)/.exec(printing.setCode)?.[0] ?? "";
  return `${event} ${editionOf(printing) ?? printing.setCode} ${printing.language}`;
}

/** Carte redressée d'une annonce ; « : » est interdit dans un nom de fichier Windows. */
export const fileOf = (id: string) => id.replaceAll(":", "_");
