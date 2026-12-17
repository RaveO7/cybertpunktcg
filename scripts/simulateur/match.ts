// Une partie complète entre deux decks, avec relevé des données utiles aux statistiques.
import { makeAgent, type AgentSpec, type SimContext } from "./agents";
import { createGame, mulberry32, runGame, shuffle, type DeckList } from "./engine";
import { INCONNUE, type Knowledge } from "./information";
import type { Enregistreur } from "./mcts/agent";
import type { Agent, GameEvent, PlayerId } from "./types";

export type GameRecord = {
  winner: PlayerId | -1;
  first: PlayerId;
  turns: number;
  /** Mains gardées (après mulligan éventuel) et mains initiales. */
  opening: [string[], string[]];
  initial: [string[], string[]];
  mulligan: [boolean, boolean];
  events: GameEvent[];
  gigs: [number, number];
  log?: string[];
};

export type PlayOptions = {
  log?: boolean;
  first?: PlayerId;
  /** Main initiale imposée au joueur 0. */
  forceHand?: string[];
  /** Décision de mulligan imposée au joueur 0 (sinon celle de l'IA). */
  forceMulligan?: boolean;
  /** Ce que chaque siège sait de la liste adverse ; partie isolée : rien (comme une partie 1 de Bo3). */
  knowledge?: [Knowledge, Knowledge];
  /** Auto-jeu : décisions de l'IA forte enregistrées pour l'entraînement des réseaux. */
  enregistrer?: Enregistreur;
};

export function playGame(ctx: SimContext, decks: [DeckList, DeckList], seed: number, specs: [AgentSpec, AgentSpec], opts: PlayOptions = {}): GameRecord {
  const knowledge = opts.knowledge ?? [INCONNUE, INCONNUE];
  const agents: [Agent, Agent] = [
    makeAgent(specs[0], { knowledge: knowledge[0], priors: ctx.priors }, opts.enregistrer),
    makeAgent(specs[1], { knowledge: knowledge[1], priors: ctx.priors }, opts.enregistrer),
  ];
  const rng = mulberry32(seed);
  const g = createGame(ctx.defs, decks, agents, rng, { log: opts.log, events: true, first: opts.first });
  if (opts.forceHand) {
    const ps = g.players[0];
    ps.deck.push(...ps.hand);
    ps.hand = [];
    for (const c of opts.forceHand) {
      const i = ps.deck.indexOf(c);
      if (i >= 0) ps.hand.push(...ps.deck.splice(i, 1));
    }
    shuffle(ps.deck, rng);
  }
  if (opts.forceMulligan !== undefined) {
    const forced = opts.forceMulligan;
    agents[0] = { ...agents[0], mulligan: () => forced };
    g.agents = agents;
  }
  runGame(g);
  return {
    winner: g.winner ?? -1,
    first: g.first,
    turns: g.turn,
    opening: g.opening,
    initial: g.initial,
    mulligan: [g.players[0].mulliganed, g.players[1].mulliganed],
    events: g.events ?? [],
    gigs: [g.players[0].gigs.length, g.players[1].gigs.length],
    log: g.log ?? undefined,
  };
}
