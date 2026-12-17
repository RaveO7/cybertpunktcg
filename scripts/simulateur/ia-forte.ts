// IA forte en place (ia-forte.json, versionné) : réglages de la recherche Monte-Carlo, réseau éventuel et taux
// d'adoption. Absente : pas d'IA forte, tout est joué par l'IA rapide. Une candidate qui ne bat pas l'IA en place
// à plus de 55 % est écrite dans ia-forte-candidate.json (ignoré par Git), sans rien remplacer.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { AgentSpec } from "./agents";
import { ADOPTION_THRESHOLD } from "./apprentissage";
import type { GreedyOptions } from "./ia";

export const STRONG_FILE = path.join(__dirname, "ia-forte.json");
export const STRONG_CANDIDATE_FILE = path.join(__dirname, "ia-forte-candidate.json");

const iaForteSchema = z.object({
  simulations: z.number().int().positive(),
  cPuct: z.number().positive(),
  T: z.number().positive(),
  /** Chemin du modèle relatif à scripts/simulateur, ou null : évaluation de l'IA rapide. */
  reseau: z.string().nullable(),
  adoption: z.object({ contre: z.enum(["rapide", "forte"]), taux: z.number(), parties: z.number().int(), date: z.string() }),
});

export type IaForte = z.infer<typeof iaForteSchema>;

export function readStrongAi(file = STRONG_FILE): IaForte | null {
  return existsSync(file) ? iaForteSchema.parse(JSON.parse(readFileSync(file, "utf8"))) : null;
}

/** IA forte jouable : simulations multipliées par le facteur du mode, réseau en chemin absolu pour les fils de calcul. */
export function strongSpec(f: Pick<IaForte, "simulations" | "cPuct" | "T" | "reseau">, ia: GreedyOptions, facteur = 1): AgentSpec {
  return {
    niveau: "forte",
    ia,
    mcts: { simulations: Math.round(f.simulations * facteur), cPuct: f.cPuct, T: f.T },
    reseau: f.reseau === null ? null : path.resolve(__dirname, f.reseau),
  };
}

export function strongLabel(f: IaForte, facteur = 1): string {
  const quoi = f.reseau ? "Monte-Carlo + réseaux politique/valeur" : "Monte-Carlo, évaluation de l'IA rapide";
  return `IA forte (${quoi}, ${Math.round(f.simulations * facteur)} simulations par décision ; adoptée le ${f.adoption.date.slice(0, 10)} à ${Math.round(f.adoption.taux * 1000) / 10} % contre l'IA ${f.adoption.contre})`;
}

/** Adoption : plus de 55 % contre l'IA en place, sinon candidate. Renvoie le fichier écrit. */
export function adopterOuCandidate(f: Omit<IaForte, "adoption">, taux: number, parties: number, contre: IaForte["adoption"]["contre"], files = { place: STRONG_FILE, candidate: STRONG_CANDIDATE_FILE }) {
  const adopted = taux > ADOPTION_THRESHOLD;
  const file = adopted ? files.place : files.candidate;
  const data: IaForte = { ...f, adoption: { contre, taux, parties, date: new Date().toISOString() } };
  writeFileSync(file, JSON.stringify(data, null, 1) + "\n");
  return { adopted, file };
}
