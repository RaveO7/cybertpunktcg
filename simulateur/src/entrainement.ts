// Commandes d'évaluation et d'entraînement de l'IA forte : duel entre deux IA nommées, étape 1 (IA Monte-Carlo
// sans réseau) et étape 2 (réseaux par auto-jeu), chacune adoptée si elle bat l'IA en place à plus de 55 %.
import { copyFileSync } from "node:fs";
import path from "node:path";
import { rapide, type AgentSpec } from "./agents";
import { ADOPTION_THRESHOLD, headToHead } from "./apprentissage";
import { mulberry32, type DeckList } from "./engine";
import type { GreedyOptions } from "./ia";
import { adopterOuCandidate, readStrongAi, STRONG_CANDIDATE_FILE, strongSpec, type IaForte } from "./ia-forte";
import type { Pool } from "./pool";
import { boucleAutojeu, RACINE } from "./reseau/autojeu";

/** Réglages par défaut d'une nouvelle IA Monte-Carlo (T calibré sur des parties de l'IA rapide, voir design). */
export const MCTS_PAR_DEFAUT = { simulations: 50, cPuct: 1.5, T: 60 };

/**
 * IA désignée par son nom : « rapide », « forte » (en place), « candidate » (dernière candidate refusée) ou
 * « mcts:<simulations>[:<T>] » (Monte-Carlo sans réseau, échelle T de l'évaluation).
 */
export function specNommee(nom: string, w: GreedyOptions): { status: "ok"; spec: AgentSpec } | { status: "error"; message: string } {
  if (nom === "rapide") return { status: "ok", spec: rapide(w) };
  if (nom === "forte" || nom === "candidate") {
    const f = readStrongAi(nom === "forte" ? undefined : STRONG_CANDIDATE_FILE);
    return f ? { status: "ok", spec: strongSpec(f, w) } : { status: "error", message: `Aucune IA ${nom === "forte" ? "forte en place" : "candidate"}` };
  }
  const m = /^mcts:(\d+)(?::([\d.]+))?$/.exec(nom);
  if (m) return { status: "ok", spec: strongSpec({ ...MCTS_PAR_DEFAUT, simulations: Number(m[1]), T: m[2] ? Number(m[2]) : MCTS_PAR_DEFAUT.T, reseau: null }, w) };
  return { status: "error", message: `IA inconnue : ${nom} (rapide, forte, candidate ou mcts:<simulations>[:<T>])` };
}

/** Taux de victoire de a contre b sur `parties` parties appariées (sièges inversés, mêmes graines). */
export function duel(pool: Pool, decks: DeckList[], a: AgentSpec, b: AgentSpec, parties: number, seed: number) {
  return headToHead(pool, decks, a, b, Math.max(1, Math.round(parties / 2)), seed, mulberry32(seed));
}

/** Dossier de travail de l'auto-jeu (échantillons, modèles par itération, état de reprise), hors Git. */
export const DOSSIER_ENTRAINEMENT = path.join(RACINE, "data", "ia-entrainement");

/**
 * Étape 2 : boucle d'auto-jeu, puis le meilleur réseau affronte l'IA en place ; adopté à plus de 55 %
 * (reseau/modele.json + ia-forte.json), sinon candidat (reseau/modele-candidat.json + ia-forte-candidate.json).
 */
export async function etapeReseau(
  pool: Pool,
  decks: DeckList[],
  w: GreedyOptions,
  codes: string[],
  o: { iterations: number; matchs: number; parties: number; python: string; dossier?: string; log: (s: string) => void },
) {
  const enPlace = readStrongAi();
  const reglages = { simulations: enPlace?.simulations ?? MCTS_PAR_DEFAUT.simulations, cPuct: enPlace?.cPuct ?? MCTS_PAR_DEFAUT.cPuct, T: enPlace?.T ?? MCTS_PAR_DEFAUT.T };
  const jouerDuel = (a: AgentSpec, b: AgentSpec, n: number, seed: number) => duel(pool, decks, a, b, n, seed);
  const etat = await boucleAutojeu(pool, decks, w, codes, { dossier: o.dossier ?? DOSSIER_ENTRAINEMENT, iterations: o.iterations, matchs: o.matchs, partiesEvaluation: Math.max(20, Math.round(o.parties / 4)), fenetre: 4, reglages, python: o.python, log: o.log }, jouerDuel);
  if (!etat.meilleur) return { status: "aucun" as const };
  const contre = enPlace ? "forte" : "rapide";
  const taux = await duel(pool, decks, strongSpec({ ...reglages, reseau: etat.meilleur }, w), enPlace ? strongSpec(enPlace, w) : rapide(w), o.parties, 9_600_000);
  const adopte = taux > ADOPTION_THRESHOLD;
  const nom = adopte ? "modele.json" : "modele-candidat.json";
  copyFileSync(etat.meilleur, path.join(__dirname, "reseau", nom));
  return { status: "ok" as const, taux, contre, ...adopterOuCandidate({ ...reglages, reseau: `reseau/${nom}` }, taux, o.parties, contre) };
}

/** Étape 1 : IA Monte-Carlo sans réseau contre l'IA en place (forte s'il y en a une, sinon rapide). */
export async function etapeMcts(pool: Pool, decks: DeckList[], w: GreedyOptions, reglages: Omit<IaForte, "adoption">, parties: number) {
  const enPlace = readStrongAi();
  const contre = enPlace ? "forte" : "rapide";
  const taux = await duel(pool, decks, strongSpec(reglages, w), enPlace ? strongSpec(enPlace, w) : rapide(w), parties, 9_500_000);
  return { taux, contre, ...adopterOuCandidate(reglages, taux, parties, contre) };
}
