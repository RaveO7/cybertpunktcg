// Fil de calcul : joue un lot de parties et renvoie leurs relevés au fil principal.
import { parentPort, workerData } from "node:worker_threads";
import type { DeckList } from "./engine";
import type { GreedyOptions } from "./ia";
import { playGame } from "./match";
import type { CardDef, PlayerId } from "./types";

export type Task = {
  decks: [DeckList, DeckList];
  seed: number;
  agents: [GreedyOptions, GreedyOptions];
  first?: PlayerId;
  /** Main de départ imposée au joueur 0 (étude des mains) et mulligan forcé ou interdit. */
  forceHand?: string[];
  forceMulligan?: boolean;
  tag?: string;
};

const defs = new Map((workerData.defs as CardDef[]).map((d) => [d.code, d]));

parentPort?.on("message", (msg: { id: number; tasks: Task[] }) => {
  const results = msg.tasks.map((t) => {
    const rec = playGame(defs, t.decks, t.seed, t.agents, { first: t.first, forceHand: t.forceHand, forceMulligan: t.forceMulligan });
    return { ...rec, tag: t.tag };
  });
  parentPort?.postMessage({ id: msg.id, results });
});
