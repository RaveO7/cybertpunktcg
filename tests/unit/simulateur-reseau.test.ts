import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createGame, legalActions, mulberry32, newUnit } from "../../scripts/simulateur/engine";
import { greedyAgent } from "../../scripts/simulateur/ia";
import { mctsAgent } from "../../scripts/simulateur/mcts/agent";
import { actionSize, encodeAction, encodeState, inputSize, makeVocab, SCALAIRES } from "../../scripts/simulateur/reseau/encodage";
import { networkEvaluator } from "../../scripts/simulateur/reseau/evaluateur";
import { lireModele, logits, tronc, valeur } from "../../scripts/simulateur/reseau/modele";
import type { CardDef, GameState } from "../../scripts/simulateur/types";

function card(code: string, type: CardDef["type"], cost: number | null, power: number): CardDef {
  return { code, name: code, type, color: "Red", cost, power, ram: 1, sell: true, tags: [], blocker: false, quick: false, goSolo: false, adrenaline: false, text: "", playable: true };
}

const DEFS = new Map([card("l1", "Legend", null, 0), card("l2", "Legend", null, 0), card("l3", "Legend", null, 0), card("u5", "Unit", 2, 5), card("u10", "Unit", 4, 10)].map((d) => [d.code, d]));
const DECK = { name: "d", legends: ["l1", "l2", "l3"], cards: Array.from({ length: 40 }, (_, i) => (i % 2 ? "u5" : "u10")) };
const VOCAB = makeVocab(["l1", "l2", "l3", "u10", "u5"]);

function game(): GameState {
  const a = greedyAgent();
  const g = createGame(DEFS, [DECK, DECK], [a, a], mulberry32(4), { first: 0 });
  g.players[0].eddies = 3;
  g.players[0].eddiesReady = 3;
  const u = newUnit(g, "u5");
  u.lag = false;
  g.players[0].field.push(u);
  g.players[1].field.push(newUnit(g, "u10"));
  return g;
}

const FIXTURE = JSON.parse(readFileSync(path.join(__dirname, "../fixtures/reseau-parite.json"), "utf8")) as {
  modele: unknown;
  cas: { x: [number[], number[]]; actions: number[][]; valeur: number; logits: number[] }[];
};

describe("encodage des positions", () => {
  it("ignore le contenu de la main et du deck adverses", () => {
    const a = game();
    const b = game();
    b.players[1].hand = b.players[1].hand.map(() => "u5");
    b.players[1].deck = b.players[1].deck.map(() => "u10");
    expect(encodeState(a, 0, VOCAB)).toEqual(encodeState(b, 0, VOCAB));
  });

  it("voit sa propre main", () => {
    const a = game();
    const b = game();
    b.players[0].hand = b.players[0].hand.map(() => "u5");
    expect(encodeState(a, 0, VOCAB)).not.toEqual(encodeState(b, 0, VOCAB));
  });

  it("ignore un code hors vocabulaire et reste dans les dimensions", () => {
    const g = game();
    g.players[0].hand.push("inconnue");
    const x = encodeState(g, 0, VOCAB);
    expect(x.idx.length).toBe(x.val.length);
    expect(Math.max(...x.idx)).toBeLessThan(inputSize(VOCAB));
    expect(inputSize(VOCAB)).toBe(SCALAIRES + 13 * 5);
  });

  it("encode chaque action légale de façon distincte", () => {
    const g = game();
    const actions = legalActions(g);
    const codes = actions.map((a) => JSON.stringify(encodeAction(g, 0, a, VOCAB).idx));
    expect(new Set(codes).size).toBe(actions.length);
    for (const a of actions) expect(Math.max(...encodeAction(g, 0, a, VOCAB).idx)).toBeLessThan(actionSize(VOCAB));
  });
});

describe("inférence du réseau", () => {
  const m = lireModele(FIXTURE.modele);

  it("donne les mêmes sorties que PyTorch", () => {
    for (const c of FIXTURE.cas) {
      const h = tronc(m, { idx: c.x[0], val: c.x[1] });
      expect(valeur(m, h)).toBeCloseTo(c.valeur, 4);
      logits(m, h, c.actions.map((idx) => ({ idx, val: idx.map(() => 1) }))).forEach((l, i) => expect(l).toBeCloseTo(c.logits[i], 3));
    }
  });

  it("refuse un modèle aux dimensions incohérentes", () => {
    const bad = JSON.parse(JSON.stringify(FIXTURE.modele));
    bad.vocab = ["a", "b"];
    expect(() => lireModele(bad)).toThrow(/incohérent/);
  });

  it("guide la recherche sans erreur (valeur, priors, réactions par la valeur)", () => {
    const g = game();
    const vocabFixture = lireModele(FIXTURE.modele);
    const agent = mctsAgent({ ia: {}, mcts: { simulations: 20, cPuct: 1.5, T: 20 }, info: { knowledge: { kind: "connue", liste: DECK }, priors: [] }, evaluateur: networkEvaluator(vocabFixture), reactionsParEvaluateur: true });
    const actions = legalActions(g);
    const i = agent.chooseMain(g, 0, actions);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(actions.length);
    expect(agent.chooseGig(g, 0, [4, 6])).toBeGreaterThanOrEqual(0);
  });
});
