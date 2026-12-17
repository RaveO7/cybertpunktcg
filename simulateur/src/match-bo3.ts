// Match au meilleur des trois parties, comme en tournoi : liste adverse inconnue en partie 1, connue (liste de
// la partie 1, avant side) ensuite ; le deck qui a un plan de side l'applique en parties 2 et 3 selon le trio
// de Legends adverse, révélé par la partie 1. Le perdant d'une partie commence la suivante.
import type { AgentSpec, SimContext } from "./agents";
import { mulberry32, type DeckList } from "./engine";
import { INCONNUE, type Knowledge } from "./information";
import { playGame, type GameRecord } from "./match";
import type { Enregistreur } from "./mcts/agent";
import type { PlayerId } from "./types";

export type SideSwap = { entrees: string[]; sorties: string[] };
/** Échanges de side par trio de Legends adverse (clé : trioKey). */
export type SidePlan = Record<string, SideSwap>;

export type MatchRecord = { winner: PlayerId | -1; games: GameRecord[] };

export type MatchOptions = { first?: PlayerId; plans?: [SidePlan | null, SidePlan | null]; enregistrer?: Enregistreur };

export const trioKey = (legends: string[]) => legends.slice().sort().join("+");

/** Liste après échanges de side (une entrée remplace une sortie). */
export function applySide(deck: DeckList, swap: SideSwap | undefined): DeckList {
  if (!swap || swap.entrees.length === 0) return deck;
  // decks.ts n'est pas importé ici : il charge Prisma, inutile dans les fils de calcul.
  const cards = deck.cards.slice();
  for (const o of swap.sorties) {
    const i = cards.indexOf(o);
    if (i >= 0) cards.splice(i, 1);
  }
  return { ...deck, cards: cards.concat(swap.entrees) };
}

/**
 * Premier joueur de la partie suivante : le perdant ; après une partie nulle, l'autre joueur que le précédent
 * premier. Hypothèse (règle officielle non codée dans le dépôt) : à changer ici seulement.
 */
export function nextFirst(prevFirst: PlayerId, prevWinner: PlayerId | -1): PlayerId {
  if (prevWinner === -1) return prevFirst === 0 ? 1 : 0;
  return prevWinner === 0 ? 1 : 0;
}

/** Vainqueur du match : 2 victoires ; sinon nul (une partie nulle ne compte pour personne). */
export function matchWinner(games: Pick<GameRecord, "winner">[]): PlayerId | -1 | null {
  const wins = [0, 0];
  for (const g of games) if (g.winner !== -1) wins[g.winner]++;
  if (wins[0] >= 2) return 0;
  if (wins[1] >= 2) return 1;
  return games.length >= 3 ? -1 : null;
}

/** Listes jouées et connaissance de chaque siège pour la partie d'indice k (0 = partie 1). */
export function gameSetup(decks: [DeckList, DeckList], plans: MatchOptions["plans"], k: number): { decks: [DeckList, DeckList]; knowledge: [Knowledge, Knowledge] } {
  if (k === 0) return { decks, knowledge: [INCONNUE, INCONNUE] };
  return {
    decks: [applySide(decks[0], plans?.[0]?.[trioKey(decks[1].legends)]), applySide(decks[1], plans?.[1]?.[trioKey(decks[0].legends)])],
    // Après la partie 1, chacun connaît la liste de base de l'autre, pas ses changements de side.
    knowledge: [
      { kind: "connue", liste: decks[1] },
      { kind: "connue", liste: decks[0] },
    ],
  };
}

export function playMatch(ctx: SimContext, decks: [DeckList, DeckList], seed: number, specs: [AgentSpec, AgentSpec], opts: MatchOptions = {}): MatchRecord {
  const rng = mulberry32(seed);
  const games: GameRecord[] = [];
  let first: PlayerId = opts.first ?? (rng() < 0.5 ? 0 : 1);
  for (;;) {
    const setup = gameSetup(decks, opts.plans, games.length);
    const gameSeed = Math.floor(rng() * 2 ** 31);
    const rec = playGame(ctx, setup.decks, gameSeed, specs, { first, knowledge: setup.knowledge, enregistrer: opts.enregistrer });
    games.push(rec);
    const winner = matchWinner(games);
    if (winner !== null) return { winner, games };
    first = nextFirst(rec.first, rec.winner);
  }
}
