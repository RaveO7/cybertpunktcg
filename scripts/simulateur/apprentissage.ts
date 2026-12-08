// Auto-apprentissage des poids d'évaluation par auto-jeu (stratégie d'évolution (1+λ)) : à chaque génération,
// λ variantes des poids du champion jouent contre lui sur des paires de parties à sièges inversés (même
// graine, mêmes decks tirés dans le pool). La meilleure variante est revalidée sur des parties neuves
// avant de remplacer le champion, pour ne pas garder un gagnant dû au hasard.
import type { DeckList } from "./engine";
import { DEFAULT_WEIGHTS, type Weights } from "./ia";
import type { Pool } from "./pool";
import type { Task } from "./worker";

export type Generation = { gen: number; candidateWinRate: number; validated: number | null; accepted: boolean };

function gauss(rng: () => number) {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

function pairedTasks(decks: DeckList[], cand: Weights, champ: Weights, pairs: number, seed: number, rng: () => number): Task[] {
  const tasks: Task[] = [];
  for (let i = 0; i < pairs; i++) {
    const a = decks[Math.floor(rng() * decks.length)];
    const b = decks[Math.floor(rng() * decks.length)];
    const s = seed + i;
    tasks.push({ decks: [a, b], seed: s, agents: [{ weights: cand }, { weights: champ }], tag: "c0" });
    tasks.push({ decks: [a, b], seed: s, agents: [{ weights: champ }, { weights: cand }], tag: "c1" });
  }
  return tasks;
}

/** Taux de victoire des poids `cand` contre `champ` (nuls = demi-victoire). */
export async function headToHead(pool: Pool, decks: DeckList[], cand: Weights, champ: Weights, pairs: number, seed: number, rng: () => number) {
  const results = await pool.run(pairedTasks(decks, cand, champ, pairs, seed, rng));
  let score = 0;
  for (const r of results) {
    const candSeat = r.tag === "c0" ? 0 : 1;
    if (r.winner === candSeat) score += 1;
    else if (r.winner === -1) score += 0.5;
  }
  return score / results.length;
}

export async function learnWeights(
  pool: Pool,
  decks: DeckList[],
  opts: { generations: number; lambda: number; pairs: number; rng: () => number; onGen?: (g: Generation, w: Weights) => void },
): Promise<{ weights: Weights; history: Generation[] }> {
  let champ = DEFAULT_WEIGHTS.slice();
  const history: Generation[] = [];
  let seed = 1_000_000;
  let sigma = 0.35;
  for (let gen = 1; gen <= opts.generations; gen++) {
    const mutants = Array.from({ length: opts.lambda }, () =>
      champ.map((w, i) => (i === 0 ? w : w + sigma * (Math.abs(w) + 0.5) * gauss(opts.rng))),
    );
    let best = -1;
    let bestRate = 0;
    for (let m = 0; m < mutants.length; m++) {
      const rate = await headToHead(pool, decks, mutants[m], champ, opts.pairs, seed, opts.rng);
      seed += opts.pairs;
      if (rate > bestRate) {
        bestRate = rate;
        best = m;
      }
    }
    let validated: number | null = null;
    let accepted = false;
    if (bestRate > 0.52) {
      validated = await headToHead(pool, decks, mutants[best], champ, opts.pairs * 2, seed, opts.rng);
      seed += opts.pairs * 2;
      if (validated >= 0.52) {
        champ = mutants[best];
        accepted = true;
      }
    }
    if (!accepted) sigma = Math.max(0.1, sigma * 0.85);
    const g = { gen, candidateWinRate: bestRate, validated, accepted };
    history.push(g);
    opts.onGen?.(g, champ);
  }
  return { weights: champ, history };
}
