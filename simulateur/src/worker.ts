// Fil de calcul : joue un lot de parties ou de matchs Bo3 et renvoie leurs relevés au fil principal.
import { parentPort, workerData } from "node:worker_threads";
import type { AgentSpec, SimContext } from "./agents";
import type { DeckList } from "./engine";
import type { Prior } from "./information";
import { playMatch, type SidePlan } from "./match-bo3";
import { playGame } from "./match";
import { jouerAutojeu } from "./reseau/echantillons";
import type { CardDef, PlayerId } from "./types";

type TaskBase = { decks: [DeckList, DeckList]; seed: number; agents: [AgentSpec, AgentSpec]; first?: PlayerId; tag?: string };

/** Partie isolée (liste adverse inconnue, comme une partie 1). */
export type Task = TaskBase & {
  /** Main de départ imposée au joueur 0 (étude des mains) et mulligan forcé ou interdit. */
  forceHand?: string[];
  forceMulligan?: boolean;
};

/** Match au meilleur des trois parties, avec les plans de side de chaque siège. */
export type MatchTask = TaskBase & { plans?: [SidePlan | null, SidePlan | null] };

export type WorkerMessage =
  | { id: number; kind: "partie"; tasks: Task[] }
  | { id: number; kind: "bo3"; tasks: MatchTask[] }
  /** Auto-jeu de l'IA forte : matchs Bo3 et décisions encodées dans ce vocabulaire. */
  | { id: number; kind: "autojeu"; tasks: MatchTask[]; vocab: string[] };

const ctx: SimContext = {
  defs: new Map((workerData.defs as CardDef[]).map((d) => [d.code, d])),
  priors: workerData.priors as Prior[],
};

parentPort?.on("message", (msg: WorkerMessage) => {
  const results =
    msg.kind === "partie"
      ? msg.tasks.map((t) => ({ ...playGame(ctx, t.decks, t.seed, t.agents, { first: t.first, forceHand: t.forceHand, forceMulligan: t.forceMulligan }), tag: t.tag }))
      : msg.kind === "bo3"
        ? msg.tasks.map((t) => ({ ...playMatch(ctx, t.decks, t.seed, t.agents, { first: t.first, plans: t.plans }), tag: t.tag }))
        : msg.tasks.map((t) => jouerAutojeu(ctx, t, msg.vocab));
  parentPort?.postMessage({ id: msg.id, results });
});
