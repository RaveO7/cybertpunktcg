// Choix des IA d'un lancement : l'IA rapide (poids-appris.json) pour les étapes de volume, et l'IA publiée pour
// les résultats affichés : l'IA forte en place si le mode la prévoit, sinon l'IA rapide.
import path from "node:path";
import { rapide, type AgentSpec } from "./agents";
import { learnedAgent, readAiFile } from "./genome-ia";
import type { GreedyOptions } from "./ia";
import { readStrongAi, strongLabel, strongSpec } from "./ia-forte";
import type { ModeVolumes } from "./modes";

export const SIM_DIR = __dirname;
export const WEIGHTS_FILE = path.join(SIM_DIR, "poids-appris.json");

export type IasLancement = { rapide: GreedyOptions; publiee: AgentSpec; labels: { volume: string; publiee: string } };

export function labelRapide(): string {
  const ai = readAiFile(WEIGHTS_FILE);
  return ai ? `IA rapide (gloutonne apprise le ${ai.date?.slice(0, 10) ?? "?"}, ${Math.round(ai.finalVsDefault * 1000) / 10} % contre la précédente)` : "IA rapide (poids par défaut)";
}

/** `volumes` null (démo) : IA forte en place à son réglage adopté, s'il y en a une. */
export function iasPour(volumes: ModeVolumes | null): IasLancement {
  const w = learnedAgent(WEIGHTS_FILE);
  const volume = labelRapide();
  const forte = readStrongAi();
  const facteur = volumes ? volumes.facteurSimulations : 1;
  if (!forte || facteur === null) return { rapide: w, publiee: rapide(w), labels: { volume, publiee: forte ? `${volume} — mode sans IA forte` : `${volume} — aucune IA forte adoptée` } };
  return { rapide: w, publiee: strongSpec(forte, w, facteur), labels: { volume, publiee: strongLabel(forte, facteur) } };
}
