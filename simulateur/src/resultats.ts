// Taux tirés des matchs Bo3 : matchs gagnés (affichés) et parties gagnées (note des étapes de volume, détail
// partie 1 / parties 2-3). Le deck étudié est au siège 0 sauf mention contraire.
import type { MatchRecord } from "./match-bo3";
import type { GameRecord } from "./match";
import type { PlayerId } from "./types";

export type FiltreParties = "toutes" | "partie1" | "parties23";

/** Parties gagnées par match Bo3, en moyenne : sert à convertir un volume de parties en matchs. */
export const PARTIES_PAR_MATCH = 2.5;

/** Nombre pair de matchs (paires miroirs complètes) qui joue à peu près `parties` parties (au moins 4). */
export const matchsPour = (parties: number) => 2 * Math.max(2, Math.round(parties / PARTIES_PAR_MATCH / 2));

/** 1 victoire, 0,5 nul, 0 défaite. */
export const points = (winner: PlayerId | -1, seat: PlayerId = 0) => (winner === seat ? 1 : winner === -1 ? 0.5 : 0);

export function parties(ms: MatchRecord[], filtre: FiltreParties = "toutes"): GameRecord[] {
  return ms.flatMap((m) => (filtre === "toutes" ? m.games : filtre === "partie1" ? m.games.slice(0, 1) : m.games.slice(1)));
}

const moyenne = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

/** Part des matchs gagnés (0 à 1). */
export const tauxMatchs = (ms: MatchRecord[], seat: PlayerId = 0) => moyenne(ms.map((m) => points(m.winner, seat)));

/** Part des parties gagnées (0 à 1), toutes ou partie 1 / parties 2-3 seulement. */
export const tauxParties = (ms: MatchRecord[], filtre: FiltreParties = "toutes", seat: PlayerId = 0) => moyenne(parties(ms, filtre).map((g) => points(g.winner, seat)));

/** Colonnes Bo3 des jeux de données publiés (en %, une décimale). */
export function colonnesBo3(ms: MatchRecord[]) {
  const pc = (x: number) => Math.round(x * 1000) / 10;
  return { matchs: ms.length, victoires: pc(tauxMatchs(ms)), partie_1: pc(tauxParties(ms, "partie1")), parties_2_3: pc(tauxParties(ms, "parties23")) };
}
