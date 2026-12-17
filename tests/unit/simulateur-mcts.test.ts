import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { specNommee } from "../../scripts/simulateur/entrainement";
import { adopterOuCandidate, readStrongAi, strongSpec } from "../../scripts/simulateur/ia-forte";
import { createGame, legalActions, mulberry32, newUnit } from "../../scripts/simulateur/engine";
import { DEFAULT_WEIGHTS, greedyAgent, type GreedyOptions } from "../../scripts/simulateur/ia";
import type { InfoContext } from "../../scripts/simulateur/information";
import { finalChoice, selectEdge, type Edge } from "../../scripts/simulateur/mcts/arbre";
import { linearEvaluator, mctsAgent, type MctsOptions } from "../../scripts/simulateur/mcts/agent";
import type { CardDef, GameState } from "../../scripts/simulateur/types";

function card(code: string, type: CardDef["type"], cost: number | null, power: number, extra: Partial<CardDef> = {}): CardDef {
  return { code, name: code, type, color: "Red", cost, power, ram: 1, sell: false, tags: [], blocker: false, quick: false, goSolo: false, adrenaline: false, text: "", playable: true, ...extra };
}

const DEFS = new Map(
  [
    card("l1", "Legend", null, 0),
    card("l2", "Legend", null, 0),
    card("l3", "Legend", null, 0),
    card("ad", "Unit", 2, 5, { adrenaline: true }),
    card("u5", "Unit", 2, 5),
    card("blk", "Unit", 1, 3, { blocker: true }),
  ].map((d) => [d.code, d]),
);
const DECK = { name: "test", legends: ["l1", "l2", "l3"], cards: Array.from({ length: 40 }, () => "u5") };
const INFO: InfoContext = { knowledge: { kind: "connue", liste: DECK }, priors: [] };
const MCTS: MctsOptions = { simulations: 300, cPuct: 1.5, T: 60 };

/** Prolongation (tour 15), 6 Gigs chacun, Legends révélées, 2 Eddies : poser une Unit Adrenaline puis attaquer gagne. */
function winInTwo(): GameState {
  const a = greedyAgent();
  const g = createGame(DEFS, [DECK, DECK], [a, a], mulberry32(3), { first: 0 });
  g.turn = 15;
  g.active = 0;
  for (const ps of g.players) {
    ps.gigs = [1, 2, 3, 4, 5, 6].map((value) => ({ sides: 6, value }));
    ps.fixer = [];
    for (const l of ps.legends) {
      l.faceUp = true;
      l.spent = true;
    }
  }
  g.players[0].hand = ["ad"];
  g.players[0].eddies = 2;
  g.players[0].eddiesReady = 2;
  return g;
}

/** Poids qui pénalisent fort une carte jouée (main) : l'évaluation immédiate de « poser l'Unit » baisse. */
const HAND_HEAVY: GreedyOptions = { weights: DEFAULT_WEIGHTS.map((_, i) => (i === 0 ? 10 : i === 12 ? 50 : 0)) };

const forte = (ia: GreedyOptions, mcts: MctsOptions) => mctsAgent({ ia, mcts, info: INFO, evaluateur: linearEvaluator(ia, mcts.T), reactionsParEvaluateur: false });

describe("IA forte (ISMCTS)", () => {
  it("trouve un enchaînement gagnant que l'IA rapide ne voit pas", () => {
    const g = winInTwo();
    const actions = legalActions(g);
    expect(actions.map((a) => a.k).sort()).toEqual(["end", "play"]);
    const greedy = greedyAgent(HAND_HEAVY, INFO).chooseMain(g, 0, actions);
    expect(actions[greedy].k).toBe("end");
    g.rng = mulberry32(5);
    const strong = forte(HAND_HEAVY, MCTS).chooseMain(g, 0, actions);
    expect(actions[strong].k).toBe("play");
  });

  it("avec une simulation par action, retrouve le choix de l'IA rapide", () => {
    const a = greedyAgent();
    for (let seed = 1; seed <= 5; seed++) {
      const g = createGame(DEFS, [DECK, DECK], [a, a], mulberry32(seed), { first: 0 });
      g.players[0].hand = ["u5", "blk", "ad"];
      g.players[0].eddies = 3;
      g.players[0].eddiesReady = 3;
      const enemy = newUnit(g, "u5");
      enemy.spent = true;
      g.players[1].field.push(enemy);
      const mine = newUnit(g, "u5");
      mine.lag = false;
      g.players[0].field.push(mine);
      const actions = legalActions(g);
      const ia: GreedyOptions = {};
      g.rng = mulberry32(9);
      const greedy = greedyAgent(ia, INFO).chooseMain(g, 0, actions);
      g.rng = mulberry32(9);
      const strong = forte(ia, { ...MCTS, simulations: actions.length }).chooseMain(g, 0, actions);
      expect(actions[strong]).toEqual(actions[greedy]);
    }
  });

  it("décide pareil quelle que soit la main adverse réelle", () => {
    const decide = (hand: string[]) => {
      const g = winInTwo();
      g.players[1].hand = hand;
      g.rng = mulberry32(5);
      return forte(HAND_HEAVY, { ...MCTS, simulations: 60 }).chooseMain(g, 0, legalActions(g));
    };
    expect(decide(["u5", "u5"])).toBe(decide(["blk", "ad"]));
  });

  it("est reproductible", () => {
    const run = () => {
      const g = winInTwo();
      g.rng = mulberry32(8);
      const visits: number[][] = [];
      mctsAgent({ ia: HAND_HEAVY, mcts: { ...MCTS, simulations: 50 }, info: INFO, evaluateur: linearEvaluator(HAND_HEAVY, 20), reactionsParEvaluateur: false, enregistrer: (_g, _p, _a, v) => visits.push(v) }).chooseMain(g, 0, legalActions(g));
      return visits;
    };
    expect(run()).toEqual(run());
  });
});

describe("adoption de l'IA forte", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sim-forte-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const files = { place: path.join(dir, "ia-forte.json"), candidate: path.join(dir, "candidate.json") };
  const reglages = { simulations: 200, cPuct: 1.5, T: 20, reseau: null };

  it("n'adopte qu'au-delà de 55 %, sinon écrit une candidate", () => {
    expect(adopterOuCandidate(reglages, 0.54, 2000, "rapide", files).adopted).toBe(false);
    expect(existsSync(files.place)).toBe(false);
    expect(JSON.parse(readFileSync(files.candidate, "utf8")).adoption.taux).toBe(0.54);
    const r = adopterOuCandidate(reglages, 0.61, 2000, "rapide", files);
    expect(r).toEqual({ adopted: true, file: files.place });
    const f = readStrongAi(files.place);
    expect(f?.adoption).toMatchObject({ contre: "rapide", taux: 0.61, parties: 2000 });
  });

  it("multiplie les simulations selon le mode et résout le réseau en chemin absolu", () => {
    const s = strongSpec({ ...reglages, reseau: "reseau/modele.json" }, {}, 4);
    expect(s.niveau === "forte" && s.mcts.simulations).toBe(800);
    expect(s.niveau === "forte" && s.reseau && path.isAbsolute(s.reseau)).toBe(true);
  });

  it("désigne les IA par leur nom", () => {
    expect(specNommee("rapide", {})).toEqual({ status: "ok", spec: { niveau: "rapide", ia: {} } });
    const m = specNommee("mcts:50", {});
    expect(m.status === "ok" && m.spec.niveau === "forte" && m.spec.mcts.simulations).toBe(50);
    expect(specNommee("inconnue", {}).status).toBe("error");
  });
});

describe("arbre de recherche", () => {
  const edge = (n: number, w: number, prior = 0.5, avail = 10): Edge => ({ key: "", prior, n, w, avail, child: null });

  it("estime une arête jamais essayée par la moyenne du nœud, puis suit PUCT", () => {
    expect(selectEdge([edge(3, 1), edge(0, 0)], 1.5, 0.5)).toBe(1);
    expect(selectEdge([edge(3, 3), edge(0, 0, 0.01)], 1.5, 0.5)).toBe(0);
    expect(selectEdge([edge(10, 9), edge(10, 1)], 1.5, 0.5)).toBe(0);
  });

  it("joue la plus visitée, ou tire selon les visites avec une température", () => {
    expect(finalChoice([edge(5, 1), edge(9, 2)], 0, mulberry32(1))).toBe(1);
    const picks = new Set(Array.from({ length: 40 }, (_, s) => finalChoice([edge(5, 1), edge(5, 2)], 1, mulberry32(s))));
    expect(picks).toEqual(new Set([0, 1]));
  });
});
