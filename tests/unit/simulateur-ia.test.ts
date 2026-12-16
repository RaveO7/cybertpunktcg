import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ADOPTION_THRESHOLD, nextGeneration } from "../../scripts/simulateur/apprentissage";
import { mulberry32 } from "../../scripts/simulateur/engine";
import { crossover, defaultGenome, genomeFrom, learnedAgent, mutate, type AiGenome } from "../../scripts/simulateur/genome-ia";
import { DEFAULT_WEIGHTS, HAND_CATEGORIES } from "../../scripts/simulateur/ia";

const dir = mkdtempSync(path.join(tmpdir(), "sim-ia-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function parents(): [AiGenome, AiGenome] {
  const a = defaultGenome();
  const b: AiGenome = { weights: DEFAULT_WEIGHTS.map((w) => w + 100), reactionWeights: DEFAULT_WEIGHTS.map((w) => w - 100), mulliganRule: HAND_CATEGORIES.slice(2), gig: "big-first" };
  return [a, b];
}

describe("génome de l'IA", () => {
  it("croise gène par gène et garde l'échelle", () => {
    const [a, b] = parents();
    const c = crossover(a, b, mulberry32(3));
    expect(c.weights[0]).toBe(10);
    c.weights.forEach((w, i) => i > 0 && expect([a.weights[i], b.weights[i]]).toContain(w));
    c.reactionWeights.forEach((w, i) => i > 0 && expect([a.reactionWeights[i], b.reactionWeights[i]]).toContain(w));
    expect(["eval", "big-first"]).toContain(c.gig);
    for (const cat of c.mulliganRule ?? []) expect(HAND_CATEGORIES).toContain(cat);
  });

  it("mute de façon reproductible sans toucher au premier poids", () => {
    const g = defaultGenome();
    const m1 = mutate(g, 0.35, mulberry32(9));
    const m2 = mutate(g, 0.35, mulberry32(9));
    expect(m1).toEqual(m2);
    expect(m1.weights[0]).toBe(10);
    expect(m1.reactionWeights[0]).toBe(10);
    expect(m1.weights).not.toEqual(g.weights);
  });

  it("passe les meilleures telles quelles et complète par des enfants", () => {
    const pop = Array.from({ length: 6 }, (_, i) => ({ genome: mutate(defaultGenome(), 0.3, mulberry32(i)), score: i / 10 }));
    const next = nextGeneration(pop, { size: 6, elite: 2, sigma: 0.2 }, mulberry32(1));
    expect(next).toHaveLength(6);
    expect(next[0]).toBe(pop[5].genome);
    expect(next[1]).toBe(pop[4].genome);
    for (const child of next.slice(2)) expect(pop.map((p) => p.genome)).not.toContain(child);
    expect(nextGeneration(pop, { size: 6, elite: 2, sigma: 0.2 }, mulberry32(1))).toEqual(next);
  });

  it("n'adopte qu'au-delà de 55 %", () => {
    expect(ADOPTION_THRESHOLD).toBe(0.55);
  });
});

describe("IA en place", () => {
  const history = [{ gen: 1, candidateWinRate: 0.6, validated: 0.55, accepted: true }];

  it("lit l'ancien format avec les politiques par défaut", () => {
    const file = path.join(dir, "ancien.json");
    writeFileSync(file, JSON.stringify({ weights: DEFAULT_WEIGHTS, history, finalVsDefault: 0.7 }));
    const agent = learnedAgent(file);
    expect(agent).toEqual({ weights: DEFAULT_WEIGHTS, reactionWeights: undefined, mulliganRule: undefined, gig: undefined });
    expect(genomeFrom(agent).reactionWeights).toEqual(DEFAULT_WEIGHTS);
  });

  it("lit le génome complet et refuse un fichier invalide", () => {
    const file = path.join(dir, "nouveau.json");
    const g = { ...defaultGenome(), mulliganRule: [HAND_CATEGORIES[0]], gig: "small-first" };
    writeFileSync(file, JSON.stringify({ ...g, history, finalVsDefault: 0.58 }));
    expect(learnedAgent(file)).toEqual({ weights: g.weights, reactionWeights: g.reactionWeights, mulliganRule: g.mulliganRule, gig: "small-first" });
    writeFileSync(file, JSON.stringify({ weights: [1, 2], history, finalVsDefault: 0.5 }));
    expect(() => learnedAgent(file)).toThrow();
    expect(learnedAgent(path.join(dir, "absent.json"))).toEqual({});
  });
});
