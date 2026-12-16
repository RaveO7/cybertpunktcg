// Génome d'une IA du simulateur : poids d'évaluation des actions et des réactions, règle de mulligan et
// politique de dé de Gig. Croisement, mutation et lecture du fichier de l'IA en place (poids-appris.json).
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { DEFAULT_WEIGHTS, HAND_CATEGORIES, type GigPolicy, type GreedyOptions, type Weights } from "./ia";

export const GIG_POLICIES: GigPolicy[] = ["eval", "big-first", "small-first"];

/** mulliganRule null : règle par défaut de l'IA (defaultMulligan), tant qu'aucune mutation ne l'a remplacée. */
export type AiGenome = { weights: Weights; reactionWeights: Weights; mulliganRule: string[] | null; gig: GigPolicy };

// Approximation de defaultMulligan par catégories, point de départ d'une règle apprise.
const START_RULE: string[] = HAND_CATEGORIES.slice(0, 2);

/** Point de départ sans fichier appris : poids par défaut, mulligan par défaut, dé par évaluation. */
export function defaultGenome(): AiGenome {
  return { weights: DEFAULT_WEIGHTS.slice(), reactionWeights: DEFAULT_WEIGHTS.slice(), mulliganRule: null, gig: "eval" };
}

export function gauss(rng: () => number) {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

// Le premier poids (écart de Gigs) sert d'échelle : il ne bouge jamais.
const scaled = (w: Weights) => w.map((x, i) => (i === 0 ? DEFAULT_WEIGHTS[0] : x));

const mutateWeights = (w: Weights, sigma: number, rng: () => number) => scaled(w.map((x) => x + sigma * (Math.abs(x) + 0.5) * gauss(rng)));

export function mutate(g: AiGenome, sigma: number, rng: () => number): AiGenome {
  const rule = new Set(g.mulliganRule ?? START_RULE);
  let toggled = false;
  for (const c of HAND_CATEGORIES) {
    if (rng() >= 0.1) continue;
    toggled = true;
    if (rule.has(c)) rule.delete(c);
    else rule.add(c);
  }
  return {
    weights: mutateWeights(g.weights, sigma, rng),
    reactionWeights: mutateWeights(g.reactionWeights, sigma, rng),
    mulliganRule: toggled ? HAND_CATEGORIES.filter((c) => rule.has(c)) : g.mulliganRule,
    gig: rng() < 0.05 ? GIG_POLICIES[Math.floor(rng() * GIG_POLICIES.length)] : g.gig,
  };
}

/** Croisement gène par gène : chaque poids, chaque catégorie de mulligan et la politique de Gig viennent d'un parent. */
export function crossover(a: AiGenome, b: AiGenome, rng: () => number): AiGenome {
  const pick = <T>(x: T, y: T) => (rng() < 0.5 ? x : y);
  return {
    weights: scaled(a.weights.map((x, i) => pick(x, b.weights[i]))),
    reactionWeights: scaled(a.reactionWeights.map((x, i) => pick(x, b.reactionWeights[i]))),
    mulliganRule: a.mulliganRule === null && b.mulliganRule === null ? null : HAND_CATEGORIES.filter((c) => pick((a.mulliganRule ?? START_RULE).includes(c), (b.mulliganRule ?? START_RULE).includes(c))),
    gig: pick(a.gig, b.gig),
  };
}

export const toOptions = (g: AiGenome): GreedyOptions => ({ weights: g.weights, reactionWeights: g.reactionWeights, mulliganRule: g.mulliganRule ?? undefined, gig: g.gig });

const generationSchema = z.object({ gen: z.number(), candidateWinRate: z.number(), validated: z.number().nullable(), accepted: z.boolean() });

// Ancien format : poids seuls ; nouveau : génome complet. finalVsDefault = champion contre l'IA de départ de l'apprentissage.
const aiFileSchema = z.object({
  weights: z.array(z.number()).length(DEFAULT_WEIGHTS.length),
  reactionWeights: z.array(z.number()).length(DEFAULT_WEIGHTS.length).optional(),
  mulliganRule: z.array(z.enum(HAND_CATEGORIES)).nullable().optional(),
  gig: z.enum(["eval", "big-first", "small-first"]).optional(),
  history: z.array(generationSchema),
  finalVsDefault: z.number(),
  date: z.string().optional(),
});

export type AiFile = z.infer<typeof aiFileSchema>;

export function readAiFile(file: string): AiFile | null {
  return existsSync(file) ? aiFileSchema.parse(JSON.parse(readFileSync(file, "utf8"))) : null;
}

/** IA en place : options complètes ; un ancien fichier garde mulligan par défaut, dé par évaluation, réactions sur ses poids. */
export function learnedAgent(file: string): GreedyOptions {
  const f = readAiFile(file);
  if (!f) return {};
  return { weights: f.weights, reactionWeights: f.reactionWeights, mulliganRule: f.mulliganRule ?? undefined, gig: f.gig };
}

/** Génome de départ d'un apprentissage : l'IA en place, complétée comme le fait learnedAgent. */
export function genomeFrom(o: GreedyOptions): AiGenome {
  const d = defaultGenome();
  const weights = o.weights ?? d.weights;
  return { weights, reactionWeights: o.reactionWeights ?? weights, mulliganRule: Array.isArray(o.mulliganRule) ? o.mulliganRule : null, gig: o.gig ?? "eval" };
}
