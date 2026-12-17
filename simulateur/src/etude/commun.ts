// Outils partagés par les étapes de l'étude : taux, graines, tâches contre un adversaire, cartes permises.
import type { DeckList } from "../engine";
import { rapide, type AgentSpec } from "../agents";
import type { GreedyOptions } from "../ia";
import { miroir } from "../premier-joueur";
import { allowedCards } from "../recherche/regles";
import { matchsPour, points } from "../resultats";
import type { CardDef, GameState, PlayerId } from "../types";
import type { MatchTask } from "../worker";

export type Defs = Map<string, CardDef>;

export const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
/** Demi-largeur de l'intervalle de confiance à 95 % d'une proportion. */
export const ci = (p: number, n: number) => (n > 0 ? 1.96 * Math.sqrt((p * (1 - p)) / n) : 0);

/** Part des parties (ou des matchs) gagnées par le siège donné. */
export function score(results: { winner: PlayerId | -1 }[], seat: PlayerId = 0) {
  return results.length ? results.reduce((s, r) => s + points(r.winner, seat), 0) / results.length : 0;
}

export function seedBase(label: string) {
  let h = 2166136261;
  for (const ch of label) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) % 1e8;
}

/** Matchs Bo3 du deck contre un adversaire, environ `parties` parties, en paires miroirs. */
export function vsTasks(deck: DeckList, rival: DeckList, parties: number, w: GreedyOptions | AgentSpec, label: string, extra: Partial<MatchTask> = {}): MatchTask[] {
  const base = seedBase(label + rival.name);
  const spec = "niveau" in w ? w : rapide(w);
  return Array.from({ length: matchsPour(parties) }, (_, i) => {
    const { k, first } = miroir(i);
    return { decks: [deck, rival], seed: base + k, agents: [spec, spec], first, tag: rival.name, ...extra };
  });
}

/** Copie minimale de partie pour réutiliser handFeatures (qui lit les définitions de cartes). */
export function fake(defs: Defs) {
  return { defs } as unknown as GameState;
}

/** Exemplaires d'une carte utilisables au plus (liste + side) : 3, ou ceux de la collection du joueur. */
export type Plafond = (code: string) => number;
export const SANS_PLAFOND: Plafond = () => 3;

/** Cartes permises avec ces Legends (règles de construction) et dont le joueur a au moins un exemplaire. */
export function legalCandidates(defs: Defs, deck: DeckList, plafond: Plafond = SANS_PLAFOND): string[] {
  return allowedCards(defs, deck.legends).filter((c) => plafond(c) > 0);
}

