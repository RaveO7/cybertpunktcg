// Matchup du deck contre un adversaire en Bo3 : matchs gagnés, intervalle de confiance, partie 1 / parties 2-3,
// en premier ou en second (sur les parties).
import type { MatchResult } from "../pool";
import { parties, tauxMatchs, tauxParties } from "../resultats";
import { ci, score } from "./commun";

export type Matchup = { rival: string; n: number; winRate: number; ci: number; game1: number; games23: number; onPlay: number; onDraw: number; avgTurns: number };

export function matchupOf(rival: string, ms: MatchResult[]): Matchup {
  const games = parties(ms);
  const wr = tauxMatchs(ms);
  return {
    rival,
    n: ms.length,
    winRate: wr,
    ci: ci(wr, ms.length),
    game1: tauxParties(ms, "partie1"),
    games23: tauxParties(ms, "parties23"),
    onPlay: score(games.filter((r) => r.first === 0)),
    onDraw: score(games.filter((r) => r.first === 1)),
    avgTurns: games.reduce((s, r) => s + r.turns, 0) / Math.max(1, games.length),
  };
}
