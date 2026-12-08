// Une partie complète entre deux decks, avec relevé des données utiles aux statistiques.
import { createGame, mulberry32, runGame, shuffle, type DeckList } from "./engine";
import { greedyAgent, type GreedyOptions } from "./ia";
import type { Agent, CardDef, GameEvent, PlayerId } from "./types";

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
};

export function playGame(
  defs: Map<string, CardDef>,
  decks: [DeckList, DeckList],
  seed: number,
  agentOpts: [GreedyOptions, GreedyOptions],
  opts: PlayOptions = {},
): GameRecord {
  const agents: [Agent, Agent] = [greedyAgent(agentOpts[0]), greedyAgent(agentOpts[1])];
  const rng = mulberry32(seed);
  const g = createGame(defs, decks, agents, rng, { log: opts.log, events: true, first: opts.first });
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
