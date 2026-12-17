// Échantillons d'auto-jeu : chaque décision de l'IA forte pendant un match Bo3 donne la position encodée (vue du
// joueur), ses actions légales encodées, les visites de la racine normalisées (cible de la politique) et le
// résultat de la partie pour ce joueur (cible de la valeur). Joué dans un fil de calcul.
import type { SimContext } from "../agents";
import { playMatch } from "../match-bo3";
import { points } from "../resultats";
import type { GameState, PlayerId } from "../types";
import type { MatchTask } from "../worker";
import { encodeAction, encodeState, makeVocab } from "./encodage";

export type Echantillon = { x: [number[], number[]]; a: number[][]; pi: number[]; z: number };
export type AutojeuResult = { winner: PlayerId | -1; parties: number; echantillons: Echantillon[] };

export function jouerAutojeu(ctx: SimContext, t: MatchTask, codes: string[]): AutojeuResult {
  const vocab = makeVocab(codes);
  const parPartie = new Map<GameState, (Omit<Echantillon, "z"> & { p: PlayerId })[]>();
  const m = playMatch(ctx, t.decks, t.seed, t.agents, {
    first: t.first,
    plans: t.plans,
    enregistrer: (g, p, actions, visites) => {
      const total = visites.reduce((s, v) => s + v, 0);
      if (total === 0) return;
      const x = encodeState(g, p, vocab);
      const list = parPartie.get(g) ?? [];
      list.push({ p, x: [x.idx, x.val], a: actions.map((a) => encodeAction(g, p, a, vocab).idx), pi: visites.map((v) => v / total) });
      parPartie.set(g, list);
    },
  });
  const echantillons: Echantillon[] = [];
  // Le résultat n'est connu qu'en fin de partie : la cible de valeur est ajoutée après coup.
  for (const [g, list] of parPartie) for (const { p, ...e } of list) echantillons.push({ ...e, z: points(g.winner ?? -1, p) });
  return { winner: m.winner, parties: m.games.length, echantillons };
}
