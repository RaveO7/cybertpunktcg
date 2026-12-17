// Apprentissage de l'IA par population : à chaque génération, toutes les IA jouent contre le champion et un
// panthéon d'anciens champions (parties à sièges inversés, même graine, mêmes decks tirés), toutes les parties
// partant ensemble dans le pool. Les meilleures passent telles quelles, les autres naissent du croisement de
// deux parents choisis par tournoi, puis d'une mutation. Un nouveau champion n'est adopté qu'après revalidation
// sur des parties neuves, pour ne pas garder un gagnant dû au hasard.
import { rapide, type AgentSpec } from "./agents";
import { mulberry32, type DeckList } from "./engine";
import { crossover, mutate, toOptions, type AiGenome } from "./genome-ia";
import type { Pool, Result } from "./pool";
import type { Task } from "./worker";

export type Generation = { gen: number; candidateWinRate: number; validated: number | null; accepted: boolean };

/** Seuil d'adoption du champion final contre l'IA en place. */
export const ADOPTION_THRESHOLD = 0.55;
const REVALIDATION_THRESHOLD = 0.52;

function pairedTasks(decks: DeckList[], cand: AgentSpec, other: AgentSpec, pairs: number, seed: number, rng: () => number, tag: string): Task[] {
  const tasks: Task[] = [];
  for (let i = 0; i < pairs; i++) {
    const a = decks[Math.floor(rng() * decks.length)];
    const b = decks[Math.floor(rng() * decks.length)];
    tasks.push({ decks: [a, b], seed: seed + i, agents: [cand, other], tag: `${tag}|0` });
    tasks.push({ decks: [a, b], seed: seed + i, agents: [other, cand], tag: `${tag}|1` });
  }
  return tasks;
}

/** Taux de victoire du candidat par étiquette de match (nuls = demi-victoire). */
function ratesByTag(results: (Result & { tag?: string })[]) {
  const acc = new Map<string, { score: number; n: number }>();
  for (const r of results) {
    const [tag, seat] = (r.tag as string).split("|");
    const cur = acc.get(tag) ?? { score: 0, n: 0 };
    cur.score += r.winner === Number(seat) ? 1 : r.winner === -1 ? 0.5 : 0;
    cur.n++;
    acc.set(tag, cur);
  }
  return new Map([...acc].map(([k, v]) => [k, v.score / v.n]));
}

/** Taux de victoire de `cand` contre `other`. */
export async function headToHead(pool: Pool, decks: DeckList[], cand: AgentSpec, other: AgentSpec, pairs: number, seed: number, rng: () => number) {
  return ratesByTag(await pool.run(pairedTasks(decks, cand, other, pairs, seed, rng, "h"))).get("h") as number;
}

export type Scored = { genome: AiGenome; score: number };

function tournament(ranked: Scored[], rng: () => number, size = 3): AiGenome {
  let best = ranked[Math.floor(rng() * ranked.length)];
  for (let i = 1; i < size; i++) {
    const c = ranked[Math.floor(rng() * ranked.length)];
    if (c.score > best.score) best = c;
  }
  return best.genome;
}

/** Génération suivante : les `elite` meilleures inchangées, puis des enfants croisés et mutés. */
export function nextGeneration(ranked: Scored[], o: { size: number; elite: number; sigma: number }, rng: () => number): AiGenome[] {
  const sorted = ranked.slice().sort((a, b) => b.score - a.score);
  const next = sorted.slice(0, o.elite).map((s) => s.genome);
  while (next.length < o.size) next.push(mutate(crossover(tournament(sorted, rng), tournament(sorted, rng), rng), o.sigma, rng));
  return next;
}

export type EvolveOptions = {
  generations: number;
  population: number;
  elite: number;
  pairs: number;
  hallSize: number;
  rng: () => number;
  onGen?: (g: Generation) => void;
};

export async function evolveAi(pool: Pool, decks: DeckList[], start: AiGenome, o: EvolveOptions): Promise<{ champion: AiGenome; history: Generation[] }> {
  let champion = start;
  const hall: AiGenome[] = [];
  const history: Generation[] = [];
  let sigma = 0.35;
  let population = [start, ...Array.from({ length: o.population - 1 }, () => mutate(start, sigma, o.rng))];
  let seed = 1_000_000;
  for (let gen = 1; gen <= o.generations; gen++) {
    const opponents = [champion, ...hall];
    // Mêmes parties (graines et decks) pour tous les individus face à un adversaire donné : comparaison à bruit égal.
    const tasks = opponents.flatMap((opp, j) => {
      const deckSeed = Math.floor(o.rng() * 2 ** 32);
      return population.flatMap((ind, i) => pairedTasks(decks, rapide(toOptions(ind)), rapide(toOptions(opp)), o.pairs, seed + j * o.pairs, mulberry32(deckSeed), `${i}:${j}`));
    });
    seed += opponents.length * o.pairs;
    const rates = ratesByTag(await pool.run(tasks));
    const ranked: Scored[] = population.map((genome, i) => ({ genome, score: opponents.reduce((s, _, j) => s + (rates.get(`${i}:${j}`) as number), 0) / opponents.length }));
    const challenger = ranked.filter((s) => s.genome !== champion).sort((a, b) => b.score - a.score)[0];
    let validated: number | null = null;
    let accepted = false;
    if (challenger.score > REVALIDATION_THRESHOLD) {
      validated = await headToHead(pool, decks, rapide(toOptions(challenger.genome)), rapide(toOptions(champion)), o.pairs * 2, seed, o.rng);
      seed += o.pairs * 2;
      if (validated >= REVALIDATION_THRESHOLD) {
        hall.push(champion);
        if (hall.length > o.hallSize) hall.shift();
        champion = challenger.genome;
        accepted = true;
      }
    }
    if (!accepted) sigma = Math.max(0.1, sigma * 0.85);
    const g = { gen, candidateWinRate: challenger.score, validated, accepted };
    history.push(g);
    o.onGen?.(g);
    population = nextGeneration(ranked, { size: o.population, elite: o.elite, sigma }, o.rng);
    if (!population.includes(champion)) population[population.length - 1] = champion;
  }
  return { champion, history };
}
